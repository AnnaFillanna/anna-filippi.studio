import hashlib
import importlib.util
import io
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, call

SOURCE = Path(__file__).resolve().parents[1] / "deploy/hetzner/staging/receive-staging.py"
spec = importlib.util.spec_from_file_location("receive_staging", SOURCE)
receiver = importlib.util.module_from_spec(spec)
spec.loader.exec_module(receiver)
COMMIT = "a" * 40


class StagingReceiveTests(unittest.TestCase):
    def transfer(self, header, body):
        with tempfile.TemporaryDirectory() as temporary:
            destination = Path(temporary) / "release"
            result = receiver.receive(io.BytesIO(header + body), destination)
            return result, destination.read_bytes()

    def test_receives_checked_archive(self):
        body = b"release data"
        digest = hashlib.sha256(body).hexdigest()
        header = f"{digest} {COMMIT} {len(body)}\n".encode()
        self.assertEqual(self.transfer(header, body), ((digest, COMMIT), body))

    def test_rejects_invalid_or_incomplete_transfers(self):
        body = b"release data"
        digest = hashlib.sha256(body).hexdigest()
        cases = [
            (b"bad header\n", body),
            (f"{digest} {COMMIT} {len(body) + 1}\n".encode(), body),
            (f"{digest} {COMMIT} {len(body) - 1}\n".encode(), body),
            (f"{'b' * 64} {COMMIT} {len(body)}\n".encode(), body),
            (f"{digest} {COMMIT} {receiver.MAX_BYTES + 1}\n".encode(), b""),
        ]
        for header, content in cases:
            with self.subTest(header=header), self.assertRaises(ValueError):
                self.transfer(header, content)

    def test_preflight_precedes_activation_and_mismatch_never_deploys(self):
        activator = Mock()
        activator.inspect_archive.return_value = COMMIT
        receiver.deploy(activator, Path("release"), COMMIT)
        self.assertEqual(activator.activate.call_args_list, [
            call(Path("release"), False), call(Path("release"), True)
        ])
        activator.reset_mock()
        activator.inspect_archive.return_value = "b" * 40
        with self.assertRaises(ValueError):
            receiver.deploy(activator, Path("release"), COMMIT)
        activator.activate.assert_not_called()

    def test_failed_preflight_does_not_activate(self):
        activator = Mock()
        activator.inspect_archive.return_value = COMMIT
        activator.activate.side_effect = SystemExit("preflight failed")
        with self.assertRaises(SystemExit):
            receiver.deploy(activator, Path("release"), COMMIT)
        activator.activate.assert_called_once_with(Path("release"), False)


if __name__ == "__main__":
    unittest.main()
