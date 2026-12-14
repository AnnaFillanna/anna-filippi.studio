#!/usr/bin/env python3
"""Read-only inventory; no environment values, database queries, keys or service changes."""
import hashlib
import json
from pathlib import Path
import re
import subprocess


def command(args):
    p=subprocess.run(args,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True,timeout=10)
    return p.stdout.strip() if p.returncode==0 else ''


def main():
    unit='anna-studio-target-candidate.service'
    executable=command(['systemctl','show',unit,'--property=ExecStart','--value'])
    paths=re.findall(r'/srv/[A-Za-z0-9_./-]+/server/server\.mjs(?=[\s;])',executable)
    result={'service':unit,'active':command(['systemctl','is-active',unit]),
        'user':command(['systemctl','show',unit,'--property=User','--value']),
        'stack_active':command(['systemctl','is-active','anna-target-stack.service']),
        'release_paths':paths,'releases':[]}
    for value in dict.fromkeys(paths):
        release=Path(value).parent.parent
        row={'path':str(release),'files':{}}
        for name in ('COMMIT','public/index.html','server/server.mjs'):
            path=release/name
            if path.is_file():
                row['files'][name]=hashlib.sha256(path.read_bytes()).hexdigest()
                if name=='COMMIT':
                    commit=path.read_text().strip()
                    row['commit']=commit if re.fullmatch('[a-f0-9]{40}',commit) else 'not-a-git-sha'
        result['releases'].append(row)
    nginx=command(['nginx','-T'])
    result['nginx_release_roots']=sorted(set(re.findall(r'root\s+(/srv/anna[A-Za-z0-9_./-]+);',nginx)))
    result['encrypted_mount']=command(['findmnt','-rn','-o','SOURCE,FSTYPE,OPTIONS','--mountpoint','/srv/anna-luks-target-20261210/mnt'])
    approval=Path('/run/anna-target-safety/approved-boot-id')
    result['current_boot_approved']=approval.exists() and approval.read_text().strip()==Path('/proc/sys/kernel/random/boot_id').read_text().strip()
    print(json.dumps(result,indent=2))

if __name__=='__main__':main()
