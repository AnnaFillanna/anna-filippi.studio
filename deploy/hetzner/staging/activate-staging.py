#!/usr/bin/env python3
"""Verify and atomically activate an Anna Filippi Studio staging release."""

import argparse
import hashlib
import http.client
import os
from pathlib import Path, PurePosixPath
import grp
import pwd
import re
import shutil
import socket
import stat
import subprocess
import tarfile
import tempfile
import time

BASE = Path("/srv/anna-studio-staging")
RELEASES = BASE / "releases"
CURRENT = BASE / "current"
SERVICE = "anna-staging.service"
APP_SOCKET = Path("/run/anna-staging/app.sock")
REDIS_SOCKET = Path("/run/redis/redis-server.sock")
RATE_LIMIT_ENV = Path("/etc/anna-studio-staging/rate-limit.env")
SUPABASE_ENV = Path("/etc/anna-studio-staging/supabase.env")
TARGET = "staging-local-supabase-redis"
HOST = "staging.annafilippi.studio:8443"
MAX_ARCHIVE_SIZE = 1024 * 1024 * 1024
MAX_FILES = 20000
PREVIOUS_RELEASE_PATTERN = r"releases/[a-f0-9]{40}"


def fail(message):
    raise SystemExit("ABBRUCH: " + message)


def command(args, *, check=True):
    return subprocess.run(
        args,
        check=check,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        text=True,
    )


def systemd_property(name):
    return command(
        ["systemctl", "show", SERVICE, f"--property={name}", "--value"]
    ).stdout.strip()


def sha256(path):
    result = hashlib.sha256()
    with path.open("rb") as file:
        for chunk in iter(lambda: file.read(1024 * 1024), b""):
            result.update(chunk)
    return result.hexdigest()


def check_secret_file():
    if not RATE_LIMIT_ENV.exists():
        fail("Die Rate-Limit-Environment-Datei fehlt.")
    details = RATE_LIMIT_ENV.lstat()
    if (
        not stat.S_ISREG(details.st_mode)
        or details.st_uid != 0
        or details.st_gid != 0
        or stat.S_IMODE(details.st_mode) & 0o077
    ):
        fail("Die Rate-Limit-Environment-Datei muss root gehören und darf nur für root lesbar sein.")
    secret_values = []
    for line in RATE_LIMIT_ENV.read_bytes().splitlines():
        if line.startswith(b"RATE_LIMIT_SECRET="):
            secret_values.append(line.partition(b"=")[2])
    if len(secret_values) != 1 or not re.fullmatch(rb"[A-Fa-f0-9]{64}", secret_values[0]):
        fail("Der Rate-Limit-HMAC-Schlüssel fehlt oder hat ein ungültiges Format.")


def check_supabase_health():
    if str(SUPABASE_ENV) not in systemd_property("EnvironmentFiles"):
        fail("Die Supabase-Environment-Datei ist nicht in systemd eingebunden.")
    if "VITE_SUPABASE_PUBLISHABLE_KEY" in systemd_property("UnsetEnvironment").split():
        fail("systemd entfernt den Supabase Publishable Key aus der Staging-Umgebung.")
    lines = SUPABASE_ENV.read_text(encoding="utf-8").splitlines()
    values = [
        line.partition("=")[2].strip()
        for line in lines
        if line.startswith("VITE_SUPABASE_PUBLISHABLE_KEY=")
    ]
    if len(values) != 1:
        fail("Der Supabase Publishable Key fehlt oder ist mehrfach definiert.")
    value = values[0]
    if len(value) >= 2 and value[0] in ("'", '"') and value[-1] == value[0]:
        value = value[1:-1]
    if not re.fullmatch(r"sb_publishable_[A-Za-z0-9_-]+", value):
        fail("Der Supabase Publishable Key hat ein ungültiges Format.")
    try:
        connection = http.client.HTTPConnection("127.0.0.1", 8000, timeout=2)
        try:
            connection.request("GET", "/auth/v1/health", headers={"apikey": value})
            response = connection.getresponse()
            if response.status != 200:
                fail("Self-hosted Supabase Auth auf Loopback ist nicht gesund.")
        finally:
            connection.close()
    except (OSError, http.client.HTTPException):
        fail("Self-hosted Supabase Auth auf Loopback ist nicht erreichbar.")


def check_runtime():
    if os.geteuid() != 0:
        fail("Der Aktivator muss mit sudo ausgeführt werden.")
    if systemd_property("User") != "anna-staging" or systemd_property("Group") != "www-data":
        fail("Die vorhandene Staging-Service-Identität stimmt nicht.")
    families = set(systemd_property("RestrictAddressFamilies").split())
    if not {"AF_UNIX", "AF_INET"}.issubset(families):
        fail("Der Staging-Dienst muss AF_UNIX und AF_INET für Redis und Supabase behalten.")
    supplementary = set(systemd_property("SupplementaryGroups").split())
    if "redis" not in supplementary:
        fail("Der bestehende Staging-Dienst benötigt die redis-Supplementärgruppe.")
    if str(RATE_LIMIT_ENV) not in systemd_property("EnvironmentFiles"):
        fail("Die geschützte Rate-Limit-Environment-Datei ist nicht in systemd eingebunden.")
    if "RATE_LIMIT_SECRET" in systemd_property("UnsetEnvironment").split():
        fail("systemd entfernt RATE_LIMIT_SECRET weiterhin aus der Staging-Umgebung.")
    if f"REDIS_SOCKET_PATH={REDIS_SOCKET}" not in systemd_property("Environment"):
        fail("Der Staging-Dienst ist nicht auf den lokalen Redis-Socket konfiguriert.")

    redis_group = grp.getgrnam("redis").gr_gid
    redis_user = pwd.getpwnam("redis").pw_uid
    details = REDIS_SOCKET.lstat()
    if (
        not stat.S_ISSOCK(details.st_mode)
        or details.st_uid != redis_user
        or details.st_gid != redis_group
        or stat.S_IMODE(details.st_mode) != 0o770
    ):
        fail("Der lokale Redis-Socket muss der Gruppe redis gehören und Modus 770 haben.")
    listeners = command(["ss", "-ltnH"]).stdout.splitlines()
    if any(field.endswith(":6379") for line in listeners for field in line.split()):
        fail("Der Redis-TCP-Port 6379 muss auf allen Adressen geschlossen bleiben.")
    redis_ping = command(
        [
            "runuser", "-u", "anna-staging", "-g", "www-data", "-G", "redis", "--",
            "redis-cli", "-s", str(REDIS_SOCKET), "PING",
        ],
        check=False,
    )
    if redis_ping.returncode != 0 or redis_ping.stdout.strip() != "PONG":
        fail("Redis ist für den Staging-Servicebenutzer nicht erreichbar.")

    check_secret_file()
    check_supabase_health()


def inspect_archive(archive):
    seen = set()
    total = 0
    required = {
        "COMMIT", "TARGET", "public/index.html", "public/admin.html",
        "public/sitemap.xml", "server/server.mjs",
    }
    with tarfile.open(archive, "r:gz") as bundle:
        values = {}
        for index, member in enumerate(bundle, 1):
            if index > MAX_FILES:
                fail("Das Release enthält zu viele Dateien.")
            name = member.name.removeprefix("./")
            if name in ("", "."):
                continue
            path = PurePosixPath(name)
            if (
                "\0" in name
                or path.is_absolute()
                or ".." in path.parts
                or str(path) in seen
                or path.parts[0] not in ("public", "server", "COMMIT", "TARGET")
            ):
                fail("Unsicherer oder doppelter Archivpfad.")
            if not (member.isdir() or member.isfile()):
                fail("Links und Spezialdateien im Release sind nicht zulässig.")
            seen.add(str(path))
            total += member.size
            if total > MAX_ARCHIVE_SIZE:
                fail("Das Release überschreitet das Größenlimit.")
            if name in ("COMMIT", "TARGET"):
                source = bundle.extractfile(member)
                if source is None:
                    fail("Release-Metadaten fehlen.")
                values[name] = source.read(256).decode("ascii").strip()
        if not required.issubset(seen):
            fail("Erforderliche Dateien fehlen im Release.")
    if values.get("TARGET") != TARGET:
        fail("Commit-ID oder Staging-Zielmarker stimmen nicht.")
    if not re.fullmatch(r"[a-f0-9]{40}", values["COMMIT"]):
        fail("Die Commit-ID im Archiv ist ungültig.")
    return values["COMMIT"]


def extract_archive(archive, destination):
    with tarfile.open(archive, "r:gz") as bundle:
        for member in bundle.getmembers():
            name = member.name.removeprefix("./")
            if name in ("", "."):
                continue
            path = PurePosixPath(name)
            target = destination.joinpath(*path.parts)
            if member.isdir():
                target.mkdir(parents=True, exist_ok=True)
                os.chmod(target, 0o755)
            else:
                target.parent.mkdir(parents=True, exist_ok=True)
                source = bundle.extractfile(member)
                if source is None:
                    fail("Release-Datei kann nicht gelesen werden.")
                with target.open("xb") as output:
                    shutil.copyfileobj(source, output)
                os.chmod(target, 0o644)


def tree_signature(root):
    signature = [(".", "directory", stat.S_IMODE(root.stat().st_mode))]
    for path in sorted(root.rglob("*")):
        if path.is_symlink():
            fail("Release-Verzeichnisse dürfen keine Symlinks enthalten.")
        relative = path.relative_to(root).as_posix()
        if path.is_dir():
            signature.append((relative, "directory", stat.S_IMODE(path.stat().st_mode)))
        elif path.is_file():
            signature.append((relative, "file", stat.S_IMODE(path.stat().st_mode), sha256(path)))
        else:
            fail("Unerwarteter Dateityp im Release-Verzeichnis.")
    return signature


class UnixHTTPConnection(http.client.HTTPConnection):
    def __init__(self, path):
        super().__init__("localhost", timeout=3)
        self.path = path

    def connect(self):
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.sock.settimeout(self.timeout)
        self.sock.connect(str(self.path))


def request_status(path):
    connection = UnixHTTPConnection(APP_SOCKET)
    try:
        connection.request(
            "GET",
            path,
            headers={
                "Host": HOST,
                "X-Forwarded-Proto": "https",
                "X-Real-IP": "127.0.0.1",
            },
        )
        response = connection.getresponse()
        return response.status, response.read(1024)
    finally:
        connection.close()


def wait_healthy(timeout=30):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            health_status, health_body = request_status("/health")
            session_status, _ = request_status("/api/admin/session")
            if (
                health_status == 200
                and health_body == b"ok"
                and session_status == 401
            ):
                return True
        except (OSError, http.client.HTTPException):
            pass
        time.sleep(1)
    return False


def switch_current(relative_target):
    temporary = BASE / f".current-{os.getpid()}-{time.monotonic_ns()}"
    temporary.symlink_to(relative_target)
    os.replace(temporary, CURRENT)


def prepare_release(archive, expected_sha, commit):
    RELEASES.mkdir(mode=0o755, parents=True, exist_ok=True)
    final = RELEASES / commit
    with tempfile.TemporaryDirectory(prefix=".activate-", dir=RELEASES) as temporary:
        copied_archive = Path(temporary) / "release.tar.gz"
        shutil.copyfile(archive, copied_archive)
        if sha256(copied_archive) != expected_sha:
            fail("Das Archiv änderte sich während der Prüfung.")
        if inspect_archive(copied_archive) != commit:
            fail("Commit-ID des geprüften Release-Archivs änderte sich.")
        extracted = Path(temporary) / "release"
        extracted.mkdir()
        extract_archive(copied_archive, extracted)
        os.chmod(extracted, 0o755)
        for directory in extracted.rglob("*"):
            if directory.is_dir():
                os.chmod(directory, 0o755)
        if final.exists() or final.is_symlink():
            final_details = final.lstat()
            if (
                not stat.S_ISDIR(final_details.st_mode)
                or tree_signature(extracted) != tree_signature(final)
            ):
                fail("Ein vorhandenes Release weicht vom geprüften Archiv ab.")
        else:
            os.rename(extracted, final)


def expected_archive_sha(archive):
    checksum_file = Path(f"{archive}.sha256")
    try:
        parts = checksum_file.read_text(encoding="ascii").strip().split()
    except OSError:
        fail("Die SHA-256-Datei des Release-Archivs fehlt.")
    if (
        len(parts) != 2
        or parts[1].removeprefix("*") != archive.name
        or not re.fullmatch(r"[a-f0-9]{64}", parts[0])
    ):
        fail("Die SHA-256-Datei hat ein ungültiges Format.")
    return parts[0]


def switch_and_restart(new_target, old_target):
    switch_current(new_target)
    try:
        command(["systemctl", "restart", SERVICE])
        if not wait_healthy():
            raise RuntimeError("Healthcheck fehlgeschlagen.")
    except (OSError, RuntimeError, subprocess.SubprocessError, http.client.HTTPException):
        switch_current(old_target)
        try:
            command(["systemctl", "restart", SERVICE])
        except subprocess.CalledProcessError:
            fail("Deployment und automatisches Rollback fehlgeschlagen; Staging-Service prüfen.")
        if not wait_healthy():
            fail("Deployment fehlgeschlagen; altes Release aktiviert, aber Healthcheck weiterhin fehlerhaft.")
        fail("Deployment fehlgeschlagen; vorheriges Release wurde automatisch wiederhergestellt.")


def activate(archive, activate_requested):
    expected_sha = expected_archive_sha(archive)
    if not re.fullmatch(r"[a-f0-9]{64}", expected_sha):
        fail("SHA-256 des Release-Archivs ist ungültig.")
    if not archive.is_file() or archive.stat().st_size > MAX_ARCHIVE_SIZE:
        fail("Das Release-Archiv fehlt oder überschreitet das Größenlimit.")
    if sha256(archive) != expected_sha:
        fail("SHA-256 des Release-Archivs stimmt nicht.")
    commit = inspect_archive(archive)
    check_runtime()

    if not CURRENT.is_symlink():
        fail("Das erwartete bestehende Staging-current-Symlink fehlt.")
    base_details = BASE.lstat()
    releases_details = RELEASES.lstat()
    current_details = CURRENT.lstat()
    if (
        not stat.S_ISDIR(base_details.st_mode)
        or base_details.st_uid != 0
        or stat.S_IMODE(base_details.st_mode) & 0o022
        or not stat.S_ISDIR(releases_details.st_mode)
        or releases_details.st_uid != 0
        or stat.S_IMODE(releases_details.st_mode) & 0o022
        or current_details.st_uid != 0
    ):
        fail("Die Staging-Releasepfade müssen root gehören und dürfen keine Symlinks enthalten.")
    old_target = os.readlink(CURRENT)
    if not re.fullmatch(PREVIOUS_RELEASE_PATTERN, old_target):
        fail("Das bestehende Staging-current-Symlink zeigt auf ein unerwartetes Ziel.")
    old_release = BASE / old_target
    old_release_details = old_release.lstat()
    if (
        not stat.S_ISDIR(old_release_details.st_mode)
        or old_release_details.st_uid != 0
        or stat.S_IMODE(old_release_details.st_mode) & 0o022
    ):
        fail("Das vorherige Staging-Release fehlt; Rollback wäre nicht möglich.")
    if not activate_requested:
        print("Vorprüfung erfolgreich. Es wurde nichts entpackt, umgeschaltet oder neu gestartet.")
        return

    if os.readlink(CURRENT) != old_target:
        fail("Das aktive Staging-Release änderte sich während der Vorprüfung.")
    prepare_release(archive, expected_sha, commit)
    new_target = f"releases/{commit}"
    switch_and_restart(new_target, old_target)
    print(f"Staging-Release {commit} aktiv; Supabase-, Redis-, systemd- und Nginx-Konfigurationen blieben unangetastet.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--activate", action="store_true",
                        help="Schaltet nach erfolgreicher Vorprüfung atomar um und startet nur anna-staging neu.")
    args = parser.parse_args()
    if os.geteuid() != 0:
        fail("Mit sudo ausführen.")
    try:
        activate(args.archive, args.activate)
    except (OSError, ValueError, tarfile.TarError, subprocess.SubprocessError) as error:
        fail(f"Aktivierung abgebrochen ({type(error).__name__}); Konfiguration wurde nicht ausgegeben.")


if __name__ == "__main__":
    main()
