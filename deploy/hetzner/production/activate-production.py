#!/usr/bin/python3 -I
"""Production adapter for the reviewed staging release core; installation requires approval."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys

PROFILE = Path('/etc/anna-studio/cicd.json')
CORE = Path(__file__).with_name('release-core.py')


def trusted(path, directory=False):
    for item in (path, *path.parents):
        info = item.lstat()
        if info.st_uid != 0 or stat.S_IMODE(info.st_mode) & 0o022:
            raise ValueError('Untrusted deployment path')
        if not (stat.S_ISDIR(info.st_mode) if item != path or directory else stat.S_ISREG(info.st_mode)):
            raise ValueError('Invalid deployment path type')


def validate_profile(p):
    required = {'enabled','base','service','user','socket','stack_service','mount','mount_source','boot_approval','nginx_site','nginx_sha256','bootstrap_release'}
    if set(p) != required or p['enabled'] is not True:
        raise ValueError('Production deployment is not explicitly enabled')
    for k in ('base','socket','mount','boot_approval','nginx_site'):
        if not isinstance(p[k],str) or not re.fullmatch(r'/[A-Za-z0-9_./-]+',p[k]) or '..' in Path(p[k]).parts:
            raise ValueError('Invalid profile path')
    if not p['base'].startswith('/srv/') or not p['socket'].startswith('/run/'):
        raise ValueError('Unexpected release or socket root')
    for k in ('service','stack_service'):
        if not re.fullmatch(r'anna-[a-z0-9-]+\.service',p[k]):raise ValueError('Invalid service')
    if not re.fullmatch(r'anna-[a-z0-9-]+',p['user']):raise ValueError('Invalid user')
    if not re.fullmatch(r'/dev/mapper/anna_[A-Za-z0-9_]+',p['mount_source']):raise ValueError('Invalid encrypted mapper')
    if not re.fullmatch(r'[a-f0-9]{64}',p['nginx_sha256']):raise ValueError('Invalid configuration digest')
    if not re.fullmatch(r'releases/[A-Za-z0-9][A-Za-z0-9_-]{0,80}',p['bootstrap_release']):raise ValueError('Invalid reviewed rollback release')
    return p


def output(args):
    return subprocess.run(args,check=True,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True,timeout=15).stdout.strip()


def check_runtime(core,p):
    if os.geteuid()!=0:raise ValueError('Root required')
    if output(['systemctl','is-active',p['stack_service']])!='active':raise ValueError('Encrypted stack inactive')
    fields=output(['findmnt','-rn','-o','SOURCE,FSTYPE,OPTIONS','--mountpoint',p['mount']]).split()
    if len(fields)!=3 or fields[:2]!=[p['mount_source'],'ext4'] or not {'rw','nodev','nosuid','noexec'} <= set(fields[2].split(',')):
        raise ValueError('Encrypted mount mismatch')
    approval=Path(p['boot_approval']);trusted(approval)
    if stat.S_IMODE(approval.stat().st_mode)&0o077:raise ValueError('Boot approval not private')
    if approval.read_text().strip()!=Path('/proc/sys/kernel/random/boot_id').read_text().strip():raise ValueError('Boot approval stale')
    if Path('/proc/sys/kernel/core_pattern').read_text().strip()!='|/bin/false':raise ValueError('Core protection missing')
    swaps=Path('/proc/swaps').read_text().splitlines()[1:]
    if not swaps:raise ValueError('Confirmed zram swap missing')
    for line in swaps:
        device=line.split()[0]
        if not re.fullmatch(r'/dev/zram[0-9]+',device) or Path('/sys/block',Path(device).name,'backing_dev').read_text().strip()!='none':
            raise ValueError('Unsafe swap backend')
    prop=lambda name:output(['systemctl','show',p['service'],'--property='+name,'--value'])
    if prop('User')!=p['user'] or not re.search(r'(?:^|\s)'+re.escape(str(core.CURRENT/'server/server.mjs'))+r'(?:\s|;|$)',prop('ExecStart')):
        raise ValueError('Service is not bound to the reviewed current release')
    if p['stack_service'] not in prop('BindsTo').split():raise ValueError('Stack dependency missing')
    if p['stack_service'] not in prop('After').split() or prop('LimitCORE')!='0':raise ValueError('Service boot/core safeguards missing')
    pid=prop('MainPID')
    if not re.fullmatch(r'[1-9][0-9]*',pid):raise ValueError('Backend is not running')
    # Inspect only the two routing fields; never output or forward process environment values.
    routing={}
    for entry in Path('/proc',pid,'environ').read_bytes().split(b'\0'):
        key,_,value=entry.partition(b'=')
        if key in (b'ADMIN_HTML_PATH',b'SOCKET_PATH'):routing[key]=value
    if routing.get(b'ADMIN_HTML_PATH')!=str(core.CURRENT/'public/admin.html').encode() or routing.get(b'SOCKET_PATH')!=p['socket'].encode():
        raise ValueError('Effective admin HTML or socket binding differs from approved release')
    site=Path(p['nginx_site']);trusted(site)
    if core.sha256(site)!=p['nginx_sha256'] or 'root '+str(core.CURRENT/'public')+';' not in site.read_text():
        raise ValueError('Nginx binding differs from approved current configuration')
    # This adapter only supports release-local assets; shared assets need a separately reviewed copier.
    if re.search(r'\b(?:root|alias)\s+[^;]*shared',site.read_text()):raise ValueError('Unreviewed shared asset mapping')
    output(['nginx','-t'])
    active = output(['nginx','-T'])
    sources=re.findall(r'^# configuration file (/[^\n:]+):$',active,re.MULTILINE)
    if not any(Path(source).resolve()==site.resolve() for source in sources):
        raise ValueError('Reviewed Nginx file is not active')
    if not core.wait_healthy():raise ValueError('Existing release unhealthy; activation refused')


def public_health(core, backend_health):
    if not backend_health():
        return False
    try:
        response = subprocess.run(['curl', '--silent', '--fail', '--max-time', '10',
            '--noproxy', '*', '--resolve', 'annafilippi.studio:443:127.0.0.1',
            'https://annafilippi.studio/'], check=True, stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL, timeout=12)
        return hashlib.sha256(response.stdout).hexdigest() == core.sha256(core.CURRENT/'public/index.html')
    except (OSError, subprocess.SubprocessError):
        return False


def load_adapter():
    trusted(PROFILE);trusted(CORE)
    if stat.S_IMODE(PROFILE.stat().st_mode)&0o077:raise ValueError('Profile must be root private')
    p=validate_profile(json.loads(PROFILE.read_text()))
    spec=importlib.util.spec_from_file_location('release_core',CORE);core=importlib.util.module_from_spec(spec);spec.loader.exec_module(core)
    core.command=lambda args,check=True:subprocess.run(args,check=check,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True,timeout=90)
    core.BASE=Path(p['base']);core.RELEASES=core.BASE/'releases';core.CURRENT=core.BASE/'current'
    core.PREVIOUS_RELEASE_PATTERN=r'(?:releases/[a-f0-9]{40}|'+re.escape(p['bootstrap_release'])+r')'
    core.SERVICE=p['service'];core.APP_SOCKET=Path(p['socket']);core.HOST='annafilippi.studio'
    # Promote exactly the application archive exercised in staging; no rebuild or metadata mutation.
    backend_health=core.wait_healthy
    core.wait_healthy=lambda:public_health(core,backend_health)
    core.check_runtime=lambda:check_runtime(core,p)
    return core


def inspect_archive(archive):return load_adapter().inspect_archive(archive)

def activate(archive,activate_requested):return load_adapter().activate(archive,activate_requested)


if __name__=='__main__':
    raise SystemExit('Use only the separately installed restricted receiver; no direct activation.')
