#!/usr/bin/python3 -I
"""Fixed production receiver. Install the reviewed staging receiver alongside as receiver-core.py."""
import importlib.util
from pathlib import Path
import sys

HERE=Path(__file__).parent

def main():
    # Trust checks must precede loading any shared privileged code.
    import os,stat
    path=HERE/'receiver-core.py'
    for item in (path,*path.parents):
        info=item.lstat()
        if info.st_uid!=0 or stat.S_IMODE(info.st_mode)&0o022 or not (stat.S_ISREG(info.st_mode) if item==path else stat.S_ISDIR(info.st_mode)):
            raise ValueError('Untrusted receiver core')
    spec=importlib.util.spec_from_file_location('receiver_core',path);core=importlib.util.module_from_spec(spec);spec.loader.exec_module(core)
    core.INSTALLER=HERE/'activate-production.py';core.SPOOL=Path('/var/lib/anna-production-deploy')
    core.main()

if __name__=='__main__':
    try:main()
    except (Exception,SystemExit):
        print('Production deployment rejected or failed; inspect restricted server diagnostics.',file=sys.stderr)
        sys.exit(1)
