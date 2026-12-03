import hashlib
import importlib.util
import io
from pathlib import Path
import sys
import tarfile
import tempfile
import types
import unittest
from unittest.mock import patch


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "deploy/hetzner/staging"
spec = importlib.util.spec_from_file_location("staging_setup", SOURCE / "setup-staging.py")
setup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(setup)
COMMIT = "a" * 40


def create_archive(path, extra=None, target="staging-no-backends"):
    entries = {
        "COMMIT": COMMIT,
        "TARGET": target,
        "public/index.html": "index",
        "public/admin.html": "admin",
        "public/sitemap.xml": "sitemap",
        "server/server.mjs": "server",
    }
    if extra:
        entries.update(extra)
    with tarfile.open(path, "w:gz") as archive:
        for name, value in entries.items():
            contents = value.encode()
            member = tarfile.TarInfo(name)
            member.size = len(contents)
            archive.addfile(member, io.BytesIO(contents))
    return hashlib.sha256(path.read_bytes()).hexdigest()


class SetupTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        self.archive = root / "release.tar.gz"
        self.sha = create_archive(self.archive)
        self.base = root / "base"
        self.destinations = {name: root / name for name in setup.FILES}
        patches = (
            patch.object(setup, "BASE", self.base),
            patch.object(setup, "FILES", self.destinations),
            patch.object(setup, "check_prerequisites"),
            patch.object(setup, "root_owned", side_effect=lambda path, **_kwargs: path.lstat()),
            patch.object(setup.pwd, "getpwnam", return_value=types.SimpleNamespace(pw_uid=999, pw_gid=123, pw_shell="/usr/sbin/nologin")),
            patch.object(setup.grp, "getgrnam", return_value=types.SimpleNamespace(gr_gid=123)),
        )
        for item in patches:
            item.start()
            self.addCleanup(item.stop)

    def test_prepare_is_idempotent_and_refuses_changed_release(self):
        setup.prepare(self.archive, self.sha, COMMIT)
        setup.prepare(self.archive, self.sha, COMMIT)
        self.assertEqual((self.base / "current").readlink().as_posix(), "releases/" + COMMIT)
        (self.base / "releases" / COMMIT / "public/index.html").write_text("changed")
        with self.assertRaises(SystemExit):
            setup.prepare(self.archive, self.sha, COMMIT)
        self.assertEqual((self.base / "releases" / COMMIT / "public/index.html").read_text(), "changed")

    def test_wrong_hash_and_untrusted_archive_never_activate(self):
        with self.assertRaises(SystemExit):
            setup.prepare(self.archive, "0" * 64, COMMIT)
        self.assertFalse(self.base.exists())
        self.sha = create_archive(self.archive, extra={"public/../../escape": "bad"})
        with self.assertRaises(SystemExit):
            setup.prepare(self.archive, self.sha, COMMIT)
        self.assertFalse((self.base / "current").exists())

    def test_production_target_and_existing_different_config_are_rejected(self):
        self.sha = create_archive(self.archive, target="production")
        with self.assertRaises(SystemExit):
            setup.prepare(self.archive, self.sha, COMMIT)
        self.assertFalse((self.base / "current").exists())
        self.sha = create_archive(self.archive)
        self.destinations["nginx.conf"].write_text("existing different configuration")
        with self.assertRaises(SystemExit):
            setup.prepare(self.archive, self.sha, COMMIT)
        self.assertEqual(self.destinations["nginx.conf"].read_text(), "existing different configuration")

    def test_symlink_entries_are_rejected(self):
        with tarfile.open(self.archive, "w:gz") as archive:
            link = tarfile.TarInfo("public/link")
            link.type = tarfile.SYMTYPE
            link.linkname = "/etc"
            archive.addfile(link)
        self.sha = hashlib.sha256(self.archive.read_bytes()).hexdigest()
        with self.assertRaises(SystemExit):
            setup.prepare(self.archive, self.sha, COMMIT)
        self.assertFalse((self.base / "current").exists())

    def test_isolated_staging_requires_both_explicit_confirmations(self):
        args = ["setup-staging.py", str(self.archive), self.sha, COMMIT]
        for flags in ([], ["--confirm-isolated-staging"], ["--accept-deferred-recovery"],
                      ["--confirm-prerequisites"]):
            with self.subTest(flags=flags), patch.object(sys, "argv", args + flags), \
                    patch.object(setup, "prepare") as prepare:
                with self.assertRaises(SystemExit):
                    setup.main()
                prepare.assert_not_called()
        with patch.object(sys, "argv", args + ["--confirm-isolated-staging", "--accept-deferred-recovery"]), \
                patch.object(setup, "prepare") as prepare:
            setup.main()
            prepare.assert_called_once_with(self.archive, self.sha, COMMIT)


if __name__ == "__main__":
    unittest.main()
