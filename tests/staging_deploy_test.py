import hashlib
import importlib.util
import io
import os
from pathlib import Path
import stat
import tarfile
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import call, patch

SOURCE = Path(__file__).resolve().parents[1] / "deploy/hetzner/staging/activate-staging.py"
spec = importlib.util.spec_from_file_location("activate_staging", SOURCE)
activation = importlib.util.module_from_spec(spec)
spec.loader.exec_module(activation)
COMMIT = "a" * 40


def make_archive(path, target=activation.TARGET, entries=None):
    files = {
        "COMMIT": COMMIT,
        "TARGET": target,
        "public/index.html": "index",
        "public/admin.html": "admin",
        "public/sitemap.xml": "sitemap",
        "server/server.mjs": "server",
    }
    files.update(entries or {})
    with tarfile.open(path, "w:gz") as bundle:
        for name, value in files.items():
            data = value.encode()
            info = tarfile.TarInfo(name)
            info.size = len(data)
            bundle.addfile(info, io.BytesIO(data))
    return hashlib.sha256(path.read_bytes()).hexdigest()


class StagingDeployTests(unittest.TestCase):
    def test_supabase_health_uses_configured_publishable_key(self):
        with tempfile.TemporaryDirectory() as temporary:
            env = Path(temporary) / "supabase.env"
            env.write_text('VITE_SUPABASE_PUBLISHABLE_KEY="sb_publishable_test-key"\n')
            with patch.object(activation, "SUPABASE_ENV", env), \
                 patch.object(activation, "systemd_property", side_effect=lambda name: str(env) if name == "EnvironmentFiles" else ""), \
                 patch.object(activation.http.client, "HTTPConnection") as factory:
                connection = factory.return_value
                connection.getresponse.return_value.status = 200
                activation.check_supabase_health()
                factory.assert_called_once_with("127.0.0.1", 8000, timeout=2)
                connection.request.assert_called_once_with(
                    "GET", "/auth/v1/health", headers={"apikey": "sb_publishable_test-key"}
                )
                connection.close.assert_called_once()
                connection.getresponse.return_value.status = 401
                with self.assertRaises(SystemExit):
                    activation.check_supabase_health()

    def test_supabase_health_rejects_missing_or_ambiguous_key(self):
        with tempfile.TemporaryDirectory() as temporary:
            env = Path(temporary) / "supabase.env"
            with patch.object(activation, "SUPABASE_ENV", env), \
                 patch.object(activation, "systemd_property", side_effect=lambda name: str(env) if name == "EnvironmentFiles" else ""), \
                 patch.object(activation.http.client, "HTTPConnection") as factory:
                for content in ("", "VITE_SUPABASE_PUBLISHABLE_KEY=bad\n",
                                "VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_one\nVITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_two\n"):
                    env.write_text(content)
                    with self.assertRaises(SystemExit):
                        activation.check_supabase_health()
                factory.assert_not_called()

    def test_service_template_keeps_unix_and_loopback_families_for_redis_and_supabase(self):
        service = (SOURCE.parent / "anna-staging.service").read_text()
        self.assertIn("RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6", service)
        self.assertIn("Environment=REDIS_SOCKET_PATH=/run/redis/redis-server.sock", service)
        self.assertNotRegex(service, r"(?m)^UnsetEnvironment=.*VITE_SUPABASE")
        self.assertNotRegex(service, r"(?m)^UnsetEnvironment=.*RATE_LIMIT_SECRET")

    def test_accepts_local_supabase_redis_release_and_extracts_only_regular_files(self):
        with tempfile.TemporaryDirectory() as temporary:
            archive = Path(temporary) / "release.tar.gz"
            make_archive(archive)
            self.assertEqual(activation.inspect_archive(archive), COMMIT)
            output = Path(temporary) / "release"
            output.mkdir()
            activation.extract_archive(archive, output)
            self.assertEqual((output / "server/server.mjs").read_text(), "server")
            self.assertEqual((output / "TARGET").read_text(), activation.TARGET)

    def test_rejects_wrong_target_and_path_traversal(self):
        with tempfile.TemporaryDirectory() as temporary:
            archive = Path(temporary) / "release.tar.gz"
            make_archive(archive, target="staging-no-backends")
            with self.assertRaises(SystemExit):
                activation.inspect_archive(archive)
            make_archive(archive, entries={"../outside": "unsafe"})
            with self.assertRaises(SystemExit):
                activation.inspect_archive(archive)

    def test_rejects_archive_when_file_count_exceeds_limit(self):
        with tempfile.TemporaryDirectory() as temporary:
            archive = Path(temporary) / "release.tar.gz"
            make_archive(archive)
            with patch.object(activation, "MAX_FILES", 5):
                with self.assertRaises(SystemExit):
                    activation.inspect_archive(archive)

    def test_current_switch_is_atomic_and_uses_relative_release_target(self):
        with tempfile.TemporaryDirectory() as temporary:
            base = Path(temporary)
            (base / "releases/old").mkdir(parents=True)
            (base / "releases/new").mkdir()
            activation.BASE = base
            activation.CURRENT = base / "current"
            activation.CURRENT.symlink_to("releases/old")
            activation.switch_current("releases/new")
            self.assertEqual(activation.CURRENT.readlink().as_posix(), "releases/new")

    def test_unhealthy_release_restores_previous_release(self):
        with patch.object(activation, "switch_current") as switch, \
             patch.object(activation, "command") as command, \
             patch.object(activation, "wait_healthy", side_effect=[False, True]):
            with self.assertRaisesRegex(SystemExit, "vorheriges Release wurde automatisch wiederhergestellt"):
                activation.switch_and_restart("releases/new", "releases/old")
        self.assertEqual(switch.call_args_list, [call("releases/new"), call("releases/old")])
        self.assertEqual(command.call_count, 2)

    def test_preflight_rejects_writable_release_directory(self):
        with tempfile.TemporaryDirectory() as temporary:
            base = Path(temporary)
            releases = base / "releases"
            releases.mkdir()
            old = releases / COMMIT
            old.mkdir()
            current = base / "current"
            current.symlink_to(f"releases/{COMMIT}")
            archive = base / "release.tar.gz"
            digest = make_archive(archive)
            Path(f"{archive}.sha256").write_text(f"{digest}  {archive.name}\n")
            releases.chmod(0o777)
            real_lstat = Path.lstat

            def root_owned(path):
                result = real_lstat(path)
                return SimpleNamespace(st_mode=result.st_mode, st_uid=0)

            with patch.object(activation, "BASE", base), \
                 patch.object(activation, "RELEASES", releases), \
                 patch.object(activation, "CURRENT", current), \
                 patch.object(activation, "check_runtime"), \
                 patch.object(Path, "lstat", autospec=True, side_effect=root_owned):
                with self.assertRaisesRegex(SystemExit, "Staging-Releasepfade"):
                    activation.activate(archive, False)

    def test_release_preparation_is_idempotent_only_for_identical_content(self):
        with tempfile.TemporaryDirectory() as temporary:
            archive = Path(temporary) / "release.tar.gz"
            digest = make_archive(archive)
            activation.RELEASES = Path(temporary) / "releases"
            activation.prepare_release(archive, digest, COMMIT)
            activation.prepare_release(archive, digest, COMMIT)
            self.assertTrue((activation.RELEASES / COMMIT / "server/server.mjs").is_file())

    def test_release_directories_are_accessible_with_restrictive_umask(self):
        with tempfile.TemporaryDirectory() as temporary:
            archive = Path(temporary) / "release.tar.gz"
            digest = make_archive(archive, entries={"server/assets/chunk.js": "chunk"})
            activation.RELEASES = Path(temporary) / "releases"
            old_umask = os.umask(0o077)
            try:
                activation.prepare_release(archive, digest, COMMIT)
            finally:
                os.umask(old_umask)
            release = activation.RELEASES / COMMIT
            for directory in (release, release / "server", release / "server/assets", release / "public"):
                self.assertEqual(stat.S_IMODE(directory.stat().st_mode), 0o755)

    def test_existing_release_with_inaccessible_directory_is_rejected(self):
        with tempfile.TemporaryDirectory() as temporary:
            archive = Path(temporary) / "release.tar.gz"
            digest = make_archive(archive)
            activation.RELEASES = Path(temporary) / "releases"
            activation.prepare_release(archive, digest, COMMIT)
            release = activation.RELEASES / COMMIT
            release.chmod(0o700)
            with self.assertRaises(SystemExit):
                activation.prepare_release(archive, digest, COMMIT)
            self.assertEqual(stat.S_IMODE(release.stat().st_mode), 0o700)

    def test_checksum_sidecar_must_name_the_archive_and_have_sha256_format(self):
        with tempfile.TemporaryDirectory() as temporary:
            archive = Path(temporary) / "release.tar.gz"
            archive.touch()
            checksum = Path(f"{archive}.sha256")
            checksum.write_text(f"{'b' * 64}  release.tar.gz\n")
            self.assertEqual(activation.expected_archive_sha(archive), "b" * 64)
            checksum.write_text(f"{'b' * 64}  another.tar.gz\n")
            with self.assertRaises(SystemExit):
                activation.expected_archive_sha(archive)


if __name__ == "__main__":
    unittest.main()
