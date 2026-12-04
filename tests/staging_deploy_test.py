import hashlib
import importlib.util
import io
from pathlib import Path
import tarfile
import tempfile
import unittest
from unittest.mock import patch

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

    def test_release_preparation_is_idempotent_only_for_identical_content(self):
        with tempfile.TemporaryDirectory() as temporary:
            archive = Path(temporary) / "release.tar.gz"
            digest = make_archive(archive)
            activation.RELEASES = Path(temporary) / "releases"
            activation.prepare_release(archive, digest, COMMIT)
            activation.prepare_release(archive, digest, COMMIT)
            self.assertTrue((activation.RELEASES / COMMIT / "server/server.mjs").is_file())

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
