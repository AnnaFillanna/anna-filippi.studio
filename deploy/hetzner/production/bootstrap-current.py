#!/usr/bin/env python3
"""One-time approved binding preparation. Never deploys application code or enables CI."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import pwd
import shutil
import stat
import subprocess
import sys
import tempfile
import time

BASE=Path('/srv/anna-studio')
OLD=BASE/'releases/candidate-d0-0b4aa2b8'
CURRENT=BASE/'current'
UNIT=Path('/etc/systemd/system/anna-studio-target-candidate.service')
SITE=Path('/etc/nginx/sites-available/anna-target')
SERVICE=UNIT.name
UNIT_SHA='a633a70a25fbb04ba59cf22c26b9eff96024e401c81af1edc5af28defbb8b230'
SITE_SHA='bc31181c699dc2770a023bc38ccfacb8bad970dc6c943aafb6b45c78aa158b9a'
SERVER_SHA='25028026a99de6a505cd94226ad7df3340faa59367a926874b42d7d45990f1df'
INSTALL=Path('/usr/local/libexec/anna-production-deploy')
PROFILE=Path('/etc/anna-studio/cicd.json')
ACCOUNT='anna-production-deploy'
SUDO=Path('/etc/sudoers.d/anna-production-deploy')
AUTH=Path('/var/lib/anna-production-deploy-home/.ssh/authorized_keys')
FILES={'activate-production.py','receive-production.py','release-core.py','receiver-core.py','forced-command.sh'}


def run(args,check=True):
    return subprocess.run(args,check=check,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=60).stdout


def digest(path):return hashlib.sha256(path.read_bytes()).hexdigest()


def trusted(path,directory=False):
    for item in (path,*path.parents):
        st=item.lstat()
        if st.st_uid!=0 or stat.S_IMODE(st.st_mode)&0o022 or not (stat.S_ISDIR(st.st_mode) if item!=path or directory else stat.S_ISREG(st.st_mode)):
            raise ValueError('Unsafe ownership or path type')


def binding_contents(unit,site):
    old=str(OLD);current=str(CURRENT)
    expected='ExecStart=/usr/bin/env CONTACT_ENABLED=true PROJECT_RATINGS_ENABLED=true /usr/bin/node '+old+'/server/server.mjs'
    expected_admin='Environment=ADMIN_HTML_PATH='+old+'/public/admin.html'
    if unit.splitlines().count(expected)!=1 or unit.splitlines().count(expected_admin)!=1 or unit.count(old)!=2:
        raise ValueError('Unit differs from reviewed binding')
    if site.count('root '+old+'/public;')!=1 or site.count(old)!=1:
        raise ValueError('Nginx differs from reviewed binding')
    return unit.replace(old,current).replace('/usr/bin/node '+current+'/server/server.mjs','/usr/bin/node --preserve-symlinks-main '+current+'/server/server.mjs'),site.replace(old,current)


def write_atomic(path,data,mode):
    fd,tmp=tempfile.mkstemp(prefix='.anna-cicd-',dir=path.parent)
    try:
        os.fchmod(fd,mode)
        with os.fdopen(fd,'wb') as stream:
            stream.write(data);stream.flush();os.fsync(stream.fileno())
        os.replace(tmp,path)
    finally:
        if os.path.exists(tmp):os.unlink(tmp)


def healthy(release,timeout=35):
    end=time.monotonic()+timeout
    while time.monotonic()<end:
        try:
            socket='/run/anna-studio-target-candidate/app.sock'
            args=['curl','--silent','--max-time','5','--noproxy','*','--unix-socket',socket,'-H','Host: annafilippi.studio','-H','X-Forwarded-Proto: https','-H','X-Real-IP: 127.0.0.1']
            if run(args+['--fail','http://localhost/health'])!=b'ok':raise ValueError('Health body')
            if run(args+['-o','/dev/null','-w','%{http_code}','http://localhost/api/admin/session'])!=b'401':raise ValueError('Admin status')
            page=run(['curl','--silent','--fail','--max-time','5','--noproxy','*','--resolve','annafilippi.studio:443:127.0.0.1','https://annafilippi.studio/'])
            if hashlib.sha256(page).hexdigest()!=digest(release/'public/index.html'):raise ValueError('Frontend differs')
            return True
        except (ValueError,OSError,subprocess.SubprocessError):time.sleep(1)
    return False


def effective(user):
    return run(['/usr/sbin/sshd','-T','-C',f'user={user},host=localhost,addr=127.0.0.1'])


def rollback(unit,site):
    write_atomic(UNIT,unit,0o644);write_atomic(SITE,site,0o644)
    run(['nginx','-t']);run(['systemctl','daemon-reload'])
    run(['systemctl','reset-failed',SERVICE]);run(['systemctl','restart',SERVICE]);run(['systemctl','reload','nginx'])
    if not healthy(OLD):raise RuntimeError('Rollback health failed; administrator required')


def main(bundle,apply=False):
    if os.geteuid()!=0:raise ValueError('Root required')
    os.umask(0o077)
    # Bundle is data, never imported from a writable transfer directory.
    package=json.loads(bundle.read_text())
    if set(package)!=FILES or any(not isinstance(x,str) for x in package.values()):raise ValueError('Unexpected installation bundle')
    for path in (BASE,BASE/'releases',OLD):trusted(path,True)
    for path in (UNIT,SITE,OLD/'server/server.mjs'):trusted(path)
    if digest(UNIT)!=UNIT_SHA or digest(SITE)!=SITE_SHA or digest(OLD/'server/server.mjs')!=SERVER_SHA:
        raise ValueError('Reviewed production baseline changed')
    if CURRENT.exists() or CURRENT.is_symlink():raise ValueError('Current already exists; inspect first')
    for path in (INSTALL,PROFILE,SUDO,AUTH,Path('/var/lib/anna-production-deploy'),AUTH.parent.parent):
        if path.exists() or path.is_symlink():raise ValueError('Preparation already exists; inspect first')
    if any(p.pw_name==ACCOUNT for p in pwd.getpwall()):raise ValueError('Deployment account already exists')
    if run(['systemctl','is-active','anna-target-stack.service']).strip()!=b'active':raise ValueError('Stack inactive')
    if not healthy(OLD):raise ValueError('Baseline health failed')
    original_unit=UNIT.read_bytes();original_site=SITE.read_bytes()
    new_unit,new_site=binding_contents(original_unit.decode(),original_site.decode())
    previous_ssh={u:effective(u) for u in ('anna','root','anna-staging-deploy')}
    print('PRECHECK_OK: same release, reviewed bindings, healthy baseline; no application deployment.',flush=True)
    if not apply:return
    backup=Path(tempfile.mkdtemp(prefix='anna-cicd-binding-',dir='/var/backups'));os.chmod(backup,0o700)
    (backup/'unit.before').write_bytes(original_unit);(backup/'nginx.before').write_bytes(original_site)
    (backup/'baseline.json').write_text(json.dumps({'server_sha256':SERVER_SHA,'unit_sha256':UNIT_SHA,'nginx_sha256':SITE_SHA}))
    binding_started=False
    try:
        INSTALL.mkdir(mode=0o755);os.chmod(INSTALL,0o755)
        for name,content in package.items():write_atomic(INSTALL/name,content.encode(),0o755 if name.endswith('.sh') else 0o644)
        spool=Path('/var/lib/anna-production-deploy');spool.mkdir(mode=0o700)
        PROFILE.parent.mkdir(mode=0o755,exist_ok=True);trusted(PROFILE.parent,True)
        profile={'enabled':False,'base':str(BASE),'service':SERVICE,'user':'anna-studio',
            'socket':'/run/anna-studio-target-candidate/app.sock','stack_service':'anna-target-stack.service',
            'mount':'/srv/anna-luks-target-20261210/mnt','mount_source':'/dev/mapper/anna_luks_target_20261210',
            'boot_approval':'/run/anna-target-safety/approved-boot-id','nginx_site':str(SITE),
            'nginx_sha256':hashlib.sha256(new_site.encode()).hexdigest(),'bootstrap_release':str(OLD.relative_to(BASE))}
        write_atomic(PROFILE,(json.dumps(profile,indent=2)+'\n').encode(),0o600)
        # No key creation, no existing key reuse, no incoming access until a separate key is approved.
        home=Path('/var/lib/anna-production-deploy-home');home.mkdir(mode=0o755);os.chmod(home,0o755)
        run(['useradd','--system','--no-create-home','--home-dir',str(home),'--shell','/bin/sh',ACCOUNT])
        AUTH.parent.mkdir(mode=0o755,exist_ok=True);os.chmod(AUTH.parent,0o755);trusted(AUTH.parent,True)
        write_atomic(AUTH,b'',0o644)
        sudo=f'{ACCOUNT} ALL=(root) NOPASSWD: /usr/bin/python3 -I {INSTALL}/receive-production.py\n'
        write_atomic(SUDO,sudo.encode(),0o440);run(['visudo','-c'])
        # Default AuthorizedKeysFile is root controlled; future key must carry restrict+command.
        new_ssh=effective(ACCOUNT).decode()
        if 'authorizedkeyscommand none' not in new_ssh or 'authorizedkeysfile .ssh/authorized_keys' not in new_ssh:
            raise ValueError('Unexpected SSH authentication routing; inspect before adding any key')
        if any(effective(u)!=before for u,before in previous_ssh.items()):raise ValueError('Existing SSH access would change')
        # No incoming key is installed. Profile remains disabled throughout preparation.
        binding_started=True
        CURRENT.symlink_to(str(OLD.relative_to(BASE)))
        write_atomic(UNIT,new_unit.encode(),0o644);write_atomic(SITE,new_site.encode(),0o644)
        run(['nginx','-t']);run(['systemd-analyze','verify',str(UNIT)])
        run(['systemctl','daemon-reload']);run(['systemctl','restart',SERVICE]);run(['systemctl','reload','nginx'])
        if not healthy(CURRENT):raise RuntimeError('Prepared binding unhealthy')
        pid=run(['systemctl','show',SERVICE,'--property=MainPID','--value']).decode().strip()
        routing=dict(x.split(b'=',1) for x in Path('/proc',pid,'environ').read_bytes().split(b'\0') if b'=' in x)
        if routing.get(b'ADMIN_HTML_PATH')!=str(CURRENT/'public/admin.html').encode():raise RuntimeError('Admin routing mismatch')
        if digest(CURRENT/'server/server.mjs')!=SERVER_SHA:raise RuntimeError('Application file changed')
        (backup/'SUCCESS').write_text('Same application; binding prepared; CI disabled; no key installed.\n')
        print(json.dumps({'result':'PREPARATION_OK','backup':str(backup),'same_server_sha256':SERVER_SHA,'ci_enabled':False,'authorized_keys':0,'health':'ok; admin401; HTTPS exact index'}),flush=True)
    except BaseException:
        # Remove only this run's optional SSH/sudo configuration; never any existing keys/accounts.
        for path in (SUDO,):
            if path.exists():path.unlink()
        if binding_started:
            rollback(original_unit,original_site)
            if CURRENT.is_symlink() and os.readlink(CURRENT)==str(OLD.relative_to(BASE)):CURRENT.unlink()
        print('PREPARATION_FAILED: original application bindings restored when modified; CI remains disabled. Backup: '+str(backup),file=sys.stderr)
        raise

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('bundle',type=Path);parser.add_argument('--apply-approved',action='store_true');args=parser.parse_args()
    try:main(args.bundle,args.apply_approved)
    except Exception as error:
        print('STOP: '+type(error).__name__+'; no secret values logged.',file=sys.stderr);sys.exit(1)
