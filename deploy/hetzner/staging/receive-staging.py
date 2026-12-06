#!/usr/bin/python3 -I
"""Receive one staging release through a restricted SSH command."""

import fcntl
import hashlib
import importlib.util
import os
from pathlib import Path
import re
import signal
import stat
import subprocess
import sys
import tarfile
import tempfile

INSTALLER = Path("/usr/local/libexec/anna-staging-deploy/activate-staging.py")
SPOOL = Path("/var/lib/anna-staging-deploy")
MAX_BYTES = 256 * 1024 * 1024
HEADER = re.compile(rb"([0-9a-f]{64}) ([0-9a-f]{40}) ([1-9][0-9]{0,9})\n")


def trusted_path(path, *, directory=False):
    for item in (path, *path.parents):
        info = item.lstat()
        if info.st_uid != 0 or stat.S_IMODE(info.st_mode) & 0o022:
            raise ValueError("Unsichere Eigentumsrechte oder Dateiberechtigungen.")
        if item == path and not (
            stat.S_ISDIR(info.st_mode) if directory else stat.S_ISREG(info.st_mode)
        ):
            raise ValueError("Unerwarteter Dateityp.")
        if item != path and not stat.S_ISDIR(info.st_mode):
            raise ValueError("Unsicherer übergeordneter Pfad.")


def receive(stream, destination):
    header = stream.readline(160)
    match = HEADER.fullmatch(header)
    if not match:
        raise ValueError("Ungültiger Transfer-Header.")
    expected_sha, commit, length = match.groups()
    remaining = int(length)
    if remaining > MAX_BYTES:
        raise ValueError("Release überschreitet das Größenlimit.")
    digest = hashlib.sha256()
    with destination.open("xb") as archive:
        while remaining:
            chunk = stream.read(min(1024 * 1024, remaining))
            if not chunk:
                raise ValueError("Transfer unvollständig.")
            archive.write(chunk)
            digest.update(chunk)
            remaining -= len(chunk)
    if stream.read(1):
        raise ValueError("Unerwartete zusätzliche Transferdaten.")
    if digest.hexdigest().encode("ascii") != expected_sha:
        raise ValueError("SHA-256 des Transfers stimmt nicht.")
    return expected_sha.decode("ascii"), commit.decode("ascii")


def receive_timeout(_signum, _frame):
    raise TimeoutError("Transferzeit überschritten.")


def deploy(activator, archive, commit):
    if activator.inspect_archive(archive) != commit:
        raise ValueError("Release-Commit stimmt nicht mit dem Transfer überein.")
    activator.activate(archive, False)
    activator.activate(archive, True)


def main():
    if os.geteuid() != 0 or len(sys.argv) != 1:
        raise ValueError("Nur der fest konfigurierte root-Aufruf ohne Argumente ist zulässig.")
    os.umask(0o077)
    trusted_path(INSTALLER)
    trusted_path(SPOOL, directory=True)
    if stat.S_IMODE(SPOOL.stat().st_mode) != 0o700:
        raise ValueError("Das Transferverzeichnis muss Modus 0700 haben.")

    with (SPOOL / "deploy.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        with tempfile.TemporaryDirectory(prefix="incoming-", dir=SPOOL) as temporary:
            archive = Path(temporary) / "anna-staging-release.tar.gz"
            signal.signal(signal.SIGALRM, receive_timeout)
            signal.alarm(300)
            try:
                digest, commit = receive(sys.stdin.buffer, archive)
            finally:
                signal.alarm(0)
            Path(f"{archive}.sha256").write_text(
                f"{digest}  {archive.name}\n", encoding="ascii"
            )
            spec = importlib.util.spec_from_file_location("staging_activator", INSTALLER)
            if spec is None or spec.loader is None:
                raise ValueError("Staging-Aktivator kann nicht geladen werden.")
            activator = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(activator)
            deploy(activator, archive, commit)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, TimeoutError, tarfile.TarError, subprocess.SubprocessError) as error:
        print(f"ABBRUCH: Staging-Transfer oder Aktivierung fehlgeschlagen ({type(error).__name__}).", file=sys.stderr)
        sys.exit(1)
