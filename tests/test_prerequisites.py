import unittest
from unittest.mock import patch

import prerequisites as guide


class GuideTests(unittest.TestCase):
    def test_interpreter_fallback(self):
        with patch.object(guide, "WINDOWS", False), patch.object(guide, "output", side_effect=["", "3.12.8"]):
            self.assertEqual(guide.python_command(), ("python3.12", "3.12.8"))
        with patch.object(guide, "WINDOWS", True), patch.object(guide, "output", return_value="3.13.5"):
            self.assertIn("py -3.13 -m venv", guide.instructions(6)[1])

    def test_node_version(self):
        for version in ("", "v22.12.9", "v16.3.0"):
            with patch.object(guide, "output", return_value=version), self.assertRaises(guide.CheckFailed):
                guide.check(1)
        with patch.object(guide, "output", return_value="v22.13.0"):
            self.assertIn("22.13.0", guide.check(1))

    def test_distinguishes_models_and_ignores_remote(self):
        tags = {"models": [{"name": "example-cloud", "capabilities": ["embedding"]}, {"name": "local"}]}
        with patch.object(guide, "local_json", side_effect=[tags, {"capabilities": ["completion", "vision"]}]):
            self.assertIn("Vision", guide.check(4))
        with patch.object(guide, "local_json", side_effect=[tags, {"capabilities": ["completion"]}]):
            with self.assertRaises(guide.CheckFailed):
                guide.check(5)
        with patch.object(guide, "local_json", return_value={"models": [{"name": "vec", "capabilities": ["embedding"]}]}):
            self.assertEqual(guide.check(5), "vec")

    def test_empty_index_is_valid(self):
        with patch.object(guide, "local_json", side_effect=[{"documents": 0}, {"models": [{"id": "test"}]}]):
            self.assertIn("Index: 0", guide.check(6))

    def test_reject_remote_endpoint(self):
        with self.assertRaises(guide.CheckFailed):
            guide.local_json("https://remote.example.org", "/api/tags")
