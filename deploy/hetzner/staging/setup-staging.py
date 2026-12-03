#!/usr/bin/env python3
"""Prepare, but never activate, an isolated Anna Studio staging release."""

import argparse
import filecmp
import grp
import hashlib
import os
from pathlib import Path, PurePosixPath
import pwd
import re
import shutil
import stat
import subprocess
import tarfile
import tempfile

BASE = Path("/srv/anna-studio-staging")
CONFIG = Path("/etc/anna-studio-staging")
SOURCES = Path(__file__).resolve().parent
FILES = {
    "anna-staging.service": Path("/etc/systemd/system/anna-staging.service"),
    "nginx.conf": Path("/etc/nginx/sites-available/anna-staging"),
    "anna-staging-proxy.conf": Path("/etc/nginx/snippets/anna-staging-proxy.conf"),
}
HOST = "staging.annafilippi.studio"


def fail(message):
    raise SystemExit("ABBRUCH: " + message)


def digest(path):
    result = hashlib.sha256()
    with path.open("rb") as file:
        for chunk in iter(lambda: file.read(1024 * 1024), b""):
            result.update(chunk)
    return result.hexdigest()


def root_owned(path, *, directory=False, max_mode=0o755):
    try:
        details = path.lstat()
    except FileNotFoundError:
        fail(f"{path} fehlt.")
    if stat.S_ISLNK(details.st_mode) or details.st_uid != 0:
        fail(f"{path} muss root gehören und darf kein Symlink sein.")
    if directory != stat.S_ISDIR(details.st_mode):
        fail(f"{path} hat den falschen Dateityp.")
    if not directory and not stat.S_ISREG(details.st_mode):
        fail(f"{path} muss eine reguläre Datei sein.")
    if stat.S_IMODE(details.st_mode) & ~max_mode:
        fail(f"{path} hat zu weitreichende Rechte.")
    return details


def check_prerequisites():
    if os.geteuid() != 0:
        fail("Dieses Vorbereitungsskript muss nach Freigabe mit sudo ausgeführt werden.")
    for path in (Path("/srv"), Path("/etc"), Path("/etc/nginx"), Path("/etc/nginx/sites-available"),
                 Path("/etc/nginx/snippets"), Path("/etc/systemd/system")):
        root_owned(path, directory=True)
    config_dir = root_owned(CONFIG, directory=True, max_mode=0o750)
    if config_dir.st_gid != grp.getgrnam("www-data").gr_gid or not config_dir.st_mode & stat.S_IXGRP:
        fail(f"{CONFIG} muss für www-data durchsuchbar sein.")
    root_owned(CONFIG / "tls", directory=True, max_mode=0o700)
    root_owned(CONFIG / "tls/fullchain.pem", max_mode=0o644)
    root_owned(CONFIG / "tls/privkey.pem", max_mode=0o600)
    password_file = root_owned(CONFIG / "htpasswd", max_mode=0o640)
    if password_file.st_gid != grp.getgrnam("www-data").gr_gid or not password_file.st_mode & stat.S_IRGRP:
        fail("htpasswd muss für die Gruppe www-data lesbar und darf nicht beschreibbar sein.")
    lines = [line for line in (CONFIG / "htpasswd").read_text().splitlines() if line.strip()]
    if not lines or any(not re.fullmatch(r"[^:\s]+:\$2[aby]\$\d\d\$[./A-Za-z0-9]{53}", line) for line in lines):
        fail("htpasswd muss mindestens einen bcrypt-Eintrag enthalten.")
    subprocess.run(["openssl", "x509", "-in", str(CONFIG / "tls/fullchain.pem"),
                    "-noout", "-checkend", "86400"],
                   check=True, stdout=subprocess.DEVNULL)
    subprocess.run(["openssl", "verify", "-CAfile", str(CONFIG / "tls/fullchain.pem"),
                    "-verify_hostname", HOST, str(CONFIG / "tls/fullchain.pem")],
                   check=True, stdout=subprocess.DEVNULL)
    cert_pub = subprocess.check_output(["openssl", "x509", "-in", str(CONFIG / "tls/fullchain.pem"), "-pubkey", "-noout"])
    key_pub = subprocess.check_output(["openssl", "pkey", "-in", str(CONFIG / "tls/privkey.pem"), "-pubout"])
    if cert_pub != key_pub:
        fail("Zertifikat und privater Schlüssel passen nicht zusammen.")
    version = subprocess.check_output(["/usr/bin/node", "--version"], text=True).strip()
    if not re.fullmatch(r"v24\.\d+\.\d+", version):
        fail("/usr/bin/node muss Node.js 24 sein.")
    for executable in ("nginx", "systemctl", "systemd-analyze", "useradd"):
        if not shutil.which(executable):
            fail(f"{executable} fehlt.")


def unpack(archive, target, commit):
    seen = set()
    total = 0
    with tarfile.open(archive, "r:gz") as bundle:
        members = bundle.getmembers()
        if len(members) > 20000:
            fail("Zu viele Artefaktdateien.")
        for member in members:
            name = member.name.removeprefix("./")
            if name in ("", "."):
                continue
            path = PurePosixPath(name)
            normalized = str(path)
            if path.is_absolute() or ".." in path.parts or normalized in seen:
                fail("Unsicherer oder doppelter Archivpfad.")
            if path.parts[0] not in ("public", "server", "COMMIT", "TARGET"):
                fail("Unerwarteter Archivinhalt.")
            if not (member.isdir() or member.isfile()):
                fail("Links und Spezialdateien im Artefakt sind nicht zulässig.")
            seen.add(normalized)
            total += member.size
            if total > 1024 * 1024 * 1024:
                fail("Artefakt überschreitet das Größenlimit.")
        for member in members:
            name = member.name.removeprefix("./")
            if name in ("", "."):
                continue
            destination = target.joinpath(*PurePosixPath(name).parts)
            if member.isdir():
                destination.mkdir(parents=True, exist_ok=True)
            else:
                destination.parent.mkdir(parents=True, exist_ok=True)
                with bundle.extractfile(member) as source, destination.open("xb") as output:
                    shutil.copyfileobj(source, output)
    if (target / "COMMIT").read_text().strip() != commit:
        fail("Commit-ID im Artefakt stimmt nicht überein.")
    if (target / "TARGET").read_text().strip() != "staging-no-backends":
        fail("Dies ist kein isoliertes Staging-Artefakt.")
    for required in ("public/index.html", "public/admin.html", "public/sitemap.xml", "server/server.mjs"):
        if not (target / required).is_file():
            fail(f"Artefaktdatei fehlt: {required}")
    for root, dirs, files in os.walk(target):
        os.chmod(root, 0o755)
        for name in files:
            os.chmod(Path(root) / name, 0o644)


def same_tree(left, right):
    comparison = filecmp.dircmp(left, right)
    return not (comparison.left_only or comparison.right_only or comparison.funny_files
                or comparison.diff_files
                or any(not same_tree(left / item, right / item) for item in comparison.common_dirs)
                or any(not filecmp.cmp(left / item, right / item, shallow=False) for item in comparison.common_files))


def install_file(source, destination):
    data = source.read_bytes()
    if destination.exists() or destination.is_symlink():
        root_owned(destination, max_mode=0o644)
        if destination.read_bytes() != data:
            fail(f"Bestehende Datei {destination} weicht ab; nichts überschreiben.")
        return
    fd = os.open(destination, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o644)
    with os.fdopen(fd, "wb") as file:
        file.write(data)


def prepare(archive, expected_sha, commit):
    check_prerequisites()
    if not re.fullmatch(r"[a-f0-9]{64}", expected_sha) or not re.fullmatch(r"[a-f0-9]{40}", commit):
        fail("SHA-256 und vollständige Git-Commit-ID müssen hexadezimal sein.")
    if not archive.is_file() or archive.stat().st_size > 1024 * 1024 * 1024:
        fail("Artefakt fehlt oder überschreitet das Größenlimit.")
    if digest(archive) != expected_sha:
        fail("SHA-256 des Artefakts stimmt nicht.")
    for source, destination in FILES.items():
        root_owned(SOURCES / source, max_mode=0o644)
        if destination.exists() or destination.is_symlink():
            root_owned(destination, max_mode=0o644)
            if destination.read_bytes() != (SOURCES / source).read_bytes():
                fail(f"Bestehende Datei {destination} weicht ab.")
    try:
        user = pwd.getpwnam("anna-staging")
    except KeyError:
        user = None
    if user and (not 0 < user.pw_uid < 1000 or user.pw_gid != grp.getgrnam("www-data").gr_gid
                 or user.pw_shell not in ("/usr/sbin/nologin", "/sbin/nologin")):
        fail("Der vorhandene Benutzer anna-staging hat unerwartete Eigenschaften.")
    if BASE.exists() or BASE.is_symlink():
        root_owned(BASE, directory=True)
    else:
        BASE.mkdir(mode=0o755)
    releases = BASE / "releases"
    if releases.exists() or releases.is_symlink():
        root_owned(releases, directory=True)
    else:
        releases.mkdir(mode=0o755)
    final = releases / commit
    current = BASE / "current"
    if current.exists() or current.is_symlink():
        if not current.is_symlink() or os.readlink(current) != f"releases/{commit}":
            fail("Ein anderes Staging-Release ist aktiv; manuelles Rollback-/Wechselverfahren verwenden.")
    with tempfile.TemporaryDirectory(prefix=".prepare-", dir=releases) as work:
        archive_copy = Path(work) / "artifact.tar.gz"
        with archive.open("rb") as source, archive_copy.open("xb") as destination:
            shutil.copyfileobj(source, destination)
        if digest(archive_copy) != expected_sha:
            fail("SHA-256 des Artefakts stimmt nicht.")
        extracted = Path(work) / "release"
        extracted.mkdir()
        unpack(archive_copy, extracted, commit)
        if final.exists() or final.is_symlink():
            root_owned(final, directory=True)
            if not same_tree(extracted, final):
                fail("Das vorhandene Release weicht vom Artefakt ab.")
        else:
            os.rename(extracted, final)
    if not user:
        subprocess.run(["useradd", "--system", "--no-create-home", "--shell", "/usr/sbin/nologin",
                        "--gid", "www-data", "anna-staging"], check=True)
    for source, destination in FILES.items():
        install_file(SOURCES / source, destination)
    if not current.is_symlink():
        current.symlink_to(f"releases/{commit}")
    print("Vorbereitet. Kein Dienst gestartet, keine Nginx-Site aktiviert oder neu geladen.")
    print("Vor Aktivierung systemd und vollständige Nginx-Konfiguration prüfen.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("sha256")
    parser.add_argument("commit")
    parser.add_argument("--confirm-isolated-staging", action="store_true",
                        help="Bestätigt die separate Installationsfreigabe und die Staging-Voraussetzungen einschließlich Host-Fingerprint.")
    parser.add_argument("--accept-deferred-recovery", action="store_true",
                        help="Akzeptiert für Staging das Risiko der noch ungetesteten Schlüsselwiederherstellung und des SSH-unabhängigen Notfallzugangs; beides bleibt vor Production verpflichtend.")
    args = parser.parse_args()
    if not args.confirm_isolated_staging or not args.accept_deferred_recovery:
        fail("Staging-Freigabe und ausdrückliche Risikoübernahme für die verschobenen Wiederherstellungsprüfungen sind erforderlich.")
    try:
        prepare(args.archive, args.sha256, args.commit)
    except (OSError, ValueError, tarfile.TarError, subprocess.SubprocessError) as error:
        fail(f"Vorbereitung fehlgeschlagen: {error}")


if __name__ == "__main__":
    main()
