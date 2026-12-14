import importlib.util
from pathlib import Path
import unittest
import subprocess
import tempfile
from unittest.mock import patch,call

ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('bootstrap',ROOT/'deploy/hetzner/production/bootstrap-current.py')
b=importlib.util.module_from_spec(spec);spec.loader.exec_module(b)

class BootstrapTests(unittest.TestCase):
    def baseline(self):
        return ('[Service]\nEnvironmentFile=/protected/unchanged.env\nEnvironment=ADMIN_HTML_PATH='+str(b.OLD)+'/public/admin.html\n'
          'ExecStart=/usr/bin/env CONTACT_ENABLED=true PROJECT_RATINGS_ENABLED=true /usr/bin/node '+str(b.OLD)+'/server/server.mjs\n')
    def test_only_paths_change_switches_and_environment_files_remain(self):
        unit=self.baseline();site='root '+str(b.OLD)+'/public;\n'
        changed,newsite=b.binding_contents(unit,site)
        self.assertEqual(changed.replace(str(b.CURRENT),str(b.OLD)).replace('node --preserve-symlinks-main ' ,'node '),unit)
        self.assertEqual(newsite.replace(str(b.CURRENT),str(b.OLD)),site)
        self.assertIn('CONTACT_ENABLED=true PROJECT_RATINGS_ENABLED=true',changed)
    def test_symlink_entrypoint_reproduces_failure_and_flag_starts(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);(root/'release').mkdir()
            (root/'release/main.mjs').write_text("import {pathToFileURL} from 'node:url'; if(import.meta.url===pathToFileURL(process.argv[1]).href) console.log('ENTRYPOINT_STARTED');")
            (root/'current').symlink_to('release',target_is_directory=True)
            target=str(root/'current/main.mjs')
            plain=subprocess.run(['node',target],capture_output=True,text=True,check=True)
            fixed=subprocess.run(['node','--preserve-symlinks-main',target],capture_output=True,text=True,check=True)
            self.assertEqual(plain.stdout,'')
            self.assertEqual(fixed.stdout,'ENTRYPOINT_STARTED\n')
            unit,_=b.binding_contents(self.baseline(),'root '+str(b.OLD)+'/public;')
            self.assertIn('/usr/bin/node --preserve-symlinks-main '+str(b.CURRENT)+'/server/server.mjs',unit)
    def test_unreviewed_service_change_rejected(self):
        with self.assertRaises(ValueError):b.binding_contents(self.baseline().replace('CONTACT_ENABLED=true','CONTACT_ENABLED=false'),'root '+str(b.OLD)+'/public;')
    def test_duplicate_roots_rejected(self):
        with self.assertRaises(ValueError):b.binding_contents(self.baseline(),('root '+str(b.OLD)+'/public;')*2)
    def test_rollback_restores_both_bindings_and_checks_health(self):
        with patch.object(b,'write_atomic') as write,patch.object(b,'run') as command,patch.object(b,'healthy',return_value=True) as health:
            b.rollback(b'unit',b'site')
            write.assert_has_calls([call(b.UNIT,b'unit',0o644),call(b.SITE,b'site',0o644)])
            self.assertIn(call(['systemctl','restart',b.SERVICE]),command.call_args_list)
            self.assertNotIn(call(['systemctl','restart','anna-target-stack.service']),command.call_args_list)
            health.assert_called_once_with(b.OLD)
    def test_healthcheck_supplies_required_proxy_headers(self):
        def response(args,check=True):
            if '--unix-socket' in args:
                self.assertIn('X-Real-IP: 127.0.0.1',args)
                self.assertIn('X-Forwarded-Proto: https',args)
                self.assertIn('Host: annafilippi.studio',args)
                return b'401' if args[-1].endswith('/api/admin/session') else b'ok'
            return b'index'
        with patch.object(b,'run',side_effect=response),patch.object(b,'digest',return_value=b.hashlib.sha256(b'index').hexdigest()):
            self.assertTrue(b.healthy(b.OLD,timeout=1))
    def test_failed_rollback_is_not_reported_successful(self):
        with patch.object(b,'write_atomic'),patch.object(b,'run'),patch.object(b,'healthy',return_value=False):
            with self.assertRaises(RuntimeError):b.rollback(b'unit',b'site')

if __name__=='__main__':unittest.main()
