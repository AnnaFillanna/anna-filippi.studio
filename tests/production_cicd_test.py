"""Offline failure-path tests: no SSH, database access or real deployments."""
import copy
import hashlib
import importlib.util
import os
from pathlib import Path
import subprocess
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

ROOT=Path(__file__).resolve().parents[1]

def load(name):
    spec=importlib.util.spec_from_file_location(name,ROOT/'deploy/hetzner/production'/f'{name}.py')
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    return module

approval=load('check-approval');activation=load('activate-production')
SHA='a'*40

class ApprovalTests(unittest.TestCase):
    def setUp(self):
        self.environment={'id':7,'protection_rules':[{'type':'required_reviewers','reviewers':[{'type':'User','reviewer':{'id':9}}]}],
            'deployment_branch_policy':{'custom_branch_policies':True,'protected_branches':False}}
        self.policies={'total_count':1,'branch_policies':[{'type':'branch','name':'main'}]}
        self.head={'object':{'sha':SHA}}
        self.approvals=[{'state':'approved','user':{'id':9},'environments':[{'id':7}]}]
    def verify(self):
        approval.verify(self.environment,self.policies,self.head,SHA,self.approvals)
    def test_explicit_owner_approval_passes(self):self.verify()
    def test_missing_protection(self):
        self.environment['protection_rules']=[]
        with self.assertRaises(ValueError):self.verify()
    def test_bypass_without_recorded_review_fails(self):
        self.approvals=[]
        with self.assertRaises(ValueError):self.verify()
    def test_wrong_reviewer(self):
        self.approvals[0]['user']['id']=12
        with self.assertRaises(ValueError):self.verify()
    def test_wrong_environment(self):
        self.approvals[0]['environments'][0]['id']=8
        with self.assertRaises(ValueError):self.verify()
    def test_rejection(self):
        self.approvals[0]['state']='rejected'
        with self.assertRaises(ValueError):self.verify()
    def test_newer_main_refuses_old_release(self):
        self.head['object']['sha']='b'*40
        with self.assertRaises(ValueError):self.verify()
    def test_wildcard_branch_is_not_main(self):
        self.policies['branch_policies'][0]['name']='*'
        with self.assertRaises(ValueError):self.verify()
    def test_rerun_cannot_reuse_old_approval(self):
        with patch.dict(os.environ,{'GITHUB_REPOSITORY':'AnnaFillanna/anna-filippi.studio','GITHUB_REF':'refs/heads/main',
             'GITHUB_EVENT_NAME':'workflow_dispatch','GITHUB_RUN_ATTEMPT':'2'},clear=True),patch.object(approval,'urlopen') as api:
            with self.assertRaises(ValueError):approval.main()
            api.assert_not_called()

PROFILE={'enabled':True,'base':'/srv/anna-studio','service':'anna-studio-target-candidate.service',
 'user':'anna-studio','socket':'/run/anna-studio-target-candidate/app.sock','stack_service':'anna-target-stack.service',
 'mount':'/srv/anna-luks-target-20261210/mnt','mount_source':'/dev/mapper/anna_luks_target_20261210',
 'boot_approval':'/run/anna-target-safety/approved-boot-id','nginx_site':'/etc/nginx/sites-available/anna-production',
 'nginx_sha256':'a'*64,'bootstrap_release':'releases/candidate-d0-0b4aa2b8'}

class RuntimeTests(unittest.TestCase):
    def test_profile_requires_explicit_activation(self):
        for enabled in (False,'true',1):
            p=copy.deepcopy(PROFILE);p['enabled']=enabled
            with self.assertRaises(ValueError):activation.validate_profile(p)
        activation.validate_profile(PROFILE)
    def test_paths_and_units_cannot_escape(self):
        for key,value in [('base','/srv/../etc'),('service','postgresql.service'),('mount_source','/dev/sda'),('nginx_sha256','bad')]:
            p=copy.deepcopy(PROFILE);p[key]=value
            with self.assertRaises(ValueError):activation.validate_profile(p)
    def test_unhealthy_backend_prevents_frontend_probe(self):
        with patch.object(activation.subprocess,'run') as command:
            self.assertFalse(activation.public_health(None,lambda:False));command.assert_not_called()
    def test_frontend_must_match_exact_current_release(self):
        core=SimpleNamespace(CURRENT=Path('/srv/anna/current'),sha256=lambda p:hashlib.sha256(b'new').hexdigest())
        with patch.object(activation.subprocess,'run',return_value=SimpleNamespace(stdout=b'old')):
            self.assertFalse(activation.public_health(core,lambda:True))
        with patch.object(activation.subprocess,'run',return_value=SimpleNamespace(stdout=b'new')) as command:
            self.assertTrue(activation.public_health(core,lambda:True))
            self.assertIn('--resolve',command.call_args.args[0]);self.assertNotIn('--insecure',command.call_args.args[0])
    def test_closed_encrypted_stack_never_restarted(self):
        with patch.object(activation.os,'geteuid',return_value=0),patch.object(activation,'output',return_value='inactive') as command:
            with self.assertRaises(ValueError):activation.check_runtime(None,PROFILE)
            self.assertEqual(len(command.call_args_list),1)
    def test_wrong_encrypted_mount_fails_before_restart(self):
        with patch.object(activation.os,'geteuid',return_value=0),patch.object(activation,'output',side_effect=['active','/dev/sda ext4 rw']) as command:
            with self.assertRaises(ValueError):activation.check_runtime(None,PROFILE)
            self.assertEqual(len(command.call_args_list),2)
    def test_forced_command_rejects_shells_and_arguments(self):
        wrapper=ROOT/'deploy/hetzner/production/forced-command.sh'
        for cmd,args in [('sh',[]),('deploy-production-v1; id',[]),('deploy-production-v1',['unexpected']),('',[])]:
            result=subprocess.run(['/bin/sh',str(wrapper),*args],env={'SSH_ORIGINAL_COMMAND':cmd},capture_output=True)
            self.assertEqual(result.returncode,64)

class CompleteRuntimeGuards(unittest.TestCase):
    def run_guard(self, changes=None, properties=None):
        values={PROFILE['boot_approval']:'boot', '/proc/sys/kernel/random/boot_id':'boot',
            '/proc/sys/kernel/core_pattern':'|/bin/false','/proc/swaps':'Filename Type Size Used Priority\n/dev/zram0 partition 1 0 100',
            '/sys/block/zram0/backing_dev':'none',PROFILE['nginx_site']:'root /srv/anna-studio/current/public;'}
        values.update(changes or {})
        props={'User':'anna-studio','ExecStart':'{ path=/usr/bin/node ; argv[]=/usr/bin/node /srv/anna-studio/current/server/server.mjs ; }',
            'BindsTo':'anna-target-stack.service','After':'anna-target-stack.service','LimitCORE':'0','MainPID':'123'}
        props.update(properties or {})
        def output(args):
            if args[:2]==['systemctl','is-active']:return 'active'
            if args[0]=='findmnt':return PROFILE['mount_source']+' ext4 rw,nodev,nosuid,noexec'
            if args[:2]==['systemctl','show']:return props[args[3].partition('=')[2]]
            if args==['nginx','-t']:return ''
            if args==['nginx','-T']:return '# configuration file '+PROFILE['nginx_site']+':'
            raise AssertionError('Unexpected command')
        core=SimpleNamespace(CURRENT=Path('/srv/anna-studio/current'),sha256=lambda p:'a'*64,wait_healthy=lambda:True)
        with patch.object(activation.os,'geteuid',return_value=0),patch.object(activation,'trusted'), \
             patch.object(activation.Path,'read_text',lambda path:values[str(path)]), \
             patch.object(activation.Path,'stat',return_value=SimpleNamespace(st_mode=0o600)), \
             patch.object(activation.Path,'read_bytes',return_value=b'ADMIN_HTML_PATH=/srv/anna-studio/current/public/admin.html\0SOCKET_PATH=/run/anna-studio-target-candidate/app.sock\0'),patch.object(activation,'output',side_effect=output):
            activation.check_runtime(core,PROFILE)
    def test_confirmed_runtime_passes(self):self.run_guard()
    def test_stale_boot_refused(self):
        with self.assertRaises(ValueError):self.run_guard({PROFILE['boot_approval']:'old'})
    def test_disk_swap_refused(self):
        with self.assertRaises(ValueError):self.run_guard({'/proc/swaps':'header\n/swapfile file 1 0 0'})
    def test_core_dumps_refused(self):
        with self.assertRaises(ValueError):self.run_guard({'/proc/sys/kernel/core_pattern':'core'})
    def test_pinned_release_refused(self):
        with self.assertRaises(ValueError):self.run_guard(properties={'ExecStart':'/usr/bin/node /srv/anna-studio/releases/old/server/server.mjs'})
    def test_wrong_service_script_refused(self):
        with self.assertRaises(ValueError):self.run_guard(properties={'ExecStart':'/usr/bin/node /srv/anna-studio/current/server/server.mjs.backup'})
    def test_missing_stack_dependency_refused(self):
        with self.assertRaises(ValueError):self.run_guard(properties={'BindsTo':''})
    def test_old_nginx_root_refused(self):
        with self.assertRaises(ValueError):self.run_guard({PROFILE['nginx_site']:'root /srv/anna-studio/releases/old/public;'})
    def test_shared_assets_require_separate_review(self):
        with self.assertRaises(ValueError):self.run_guard({PROFILE['nginx_site']:'root /srv/anna-studio/current/public; location /assets { root /srv/anna-studio/shared; }'})

class AdapterTests(unittest.TestCase):
    def test_adapter_reuses_archive_contract_and_rolls_back_only_backend(self):
        import json
        with tempfile.TemporaryDirectory() as directory:
            profile=Path(directory)/'profile.json';profile.write_text(json.dumps(PROFILE));profile.chmod(0o600)
            with patch.object(activation,'PROFILE',profile),patch.object(activation,'CORE',ROOT/'deploy/hetzner/staging/activate-staging.py'),patch.object(activation,'trusted'):
                core=activation.load_adapter()
            import re
            self.assertTrue(re.fullmatch(core.PREVIOUS_RELEASE_PATTERN,PROFILE['bootstrap_release']))
            self.assertIsNone(re.fullmatch(core.PREVIOUS_RELEASE_PATTERN,'releases/unreviewed'))
            self.assertEqual(core.TARGET,'staging-local-supabase-redis')
            with patch.object(core,'switch_current') as switch,patch.object(core,'command') as command,patch.object(core,'wait_healthy',side_effect=[False,True]):
                with self.assertRaises(SystemExit):core.switch_and_restart('releases/'+SHA,PROFILE['bootstrap_release'])
                self.assertEqual([x.args[0] for x in switch.call_args_list],['releases/'+SHA,PROFILE['bootstrap_release']])
                self.assertEqual([x.args[0] for x in command.call_args_list],[['systemctl','restart',PROFILE['service']]]*2)

if __name__=='__main__':unittest.main()
