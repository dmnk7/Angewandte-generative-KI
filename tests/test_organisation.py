import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from langchain_core.embeddings import DeterministicFakeEmbedding

from backend import organisation as org, rag, workflows
from backend.categories import Schema


class OrganisationTests(unittest.TestCase):
    def setUp(self):
        self.base = Path(self.enterContext(tempfile.TemporaryDirectory())).resolve()
        self.root = self.base / "docs"
        (self.root / "Old/Empty").mkdir(parents=True)
        self.file = self.root / "Old/policy.txt"
        self.file.write_text("Rentenversicherung")
        self.configure()
        rag.build_index([str(self.root)], 400, "test")
        self.doc = rag._catalog["documents"][0]
        self.ask = self.enterContext(patch.object(Schema, "_ask", return_value="insurance.health"))
        self.dest = self.root / Schema().paths["insurance.health"]

    def configure(self):
        rag.configure(self.base / "data", embeddings=DeterministicFakeEmbedding(size=32))

    def apply(self, action="organise"):
        plan = org.preview(action, "test", True)
        org.confirm(plan["id"])

    def test_roundtrip(self):
        key = self.doc["id"]
        before = rag._store.get(include=["embeddings"])
        plan = org.preview("organise", "test", True)
        self.assertTrue(self.file.exists())
        self.assertFalse(self.dest.exists())
        org.confirm(plan["id"])
        self.assertFalse((self.root / "Old").exists())
        self.assertEqual(rag.document_path(key), self.dest / "policy.txt")
        after = rag._store.get(include=["embeddings", "metadatas"])
        self.assertEqual(before["ids"], after["ids"])
        self.assertEqual(before["embeddings"].tolist(), after["embeddings"].tolist())
        self.assertEqual(after["metadatas"][0]["source"], str(self.dest / "policy.txt"))
        org.upload("new.txt", b"New")
        (self.root / "direct.txt").write_text("Direct")
        org.scan({"direct.txt"})
        self.assertEqual(self.ask.call_count, 3)
        self.configure()
        self.apply("rewind")
        self.assertEqual(self.file.read_text(), "Rentenversicherung")
        self.assertTrue((self.root / "Old/Empty").is_dir())
        self.assertEqual(rag.document_path(key), self.file)
        new = self.root / "New Documents" / self.dest.relative_to(self.root)
        self.assertEqual((new / "new.txt").read_text(), "New")
        self.assertEqual((new / "direct.txt").read_text(), "Direct")
        self.assertEqual(len(list(self.root.rglob("*.txt"))), 3)
        self.apply()
        self.apply("rewind")
        self.assertTrue((new / "new.txt").is_file())
        self.assertEqual(self.ask.call_count, 3)

    def test_stale_and_conflicts(self):
        plan = org.preview("organise", "test", True)
        (self.root / "policy.txt").write_text("other")
        with self.assertRaises(org.Conflict):
            org.confirm(plan["id"])
        with self.assertRaises(org.Conflict):
            self.apply()
        self.assertTrue(self.file.exists())
        (self.root / "policy.txt").unlink()
        self.apply()
        (self.dest / "policy.txt").rename(self.root / "outside.txt")
        with self.assertRaises(org.Conflict):
            self.apply("rewind")

    def test_fallback_and_resume(self):
        self.ask.return_value = "../../outside"
        plan = org.preview("organise", "test", True)
        self.assertEqual(plan["moves"][0]["categoryId"], Schema().fallback)
        with patch.object(Path, "unlink", side_effect=OSError("interrupted")):
            with self.assertRaises(OSError):
                org.confirm(plan["id"])
        self.configure()
        org.confirm(org.status()["pending"]["id"])
        self.assertFalse(self.file.exists())
        self.apply("rewind")
        self.assertEqual(self.file.read_text(), "Rentenversicherung")

    def test_symlink(self):
        (self.root / "Versicherungen").symlink_to(self.base, target_is_directory=True)
        with self.assertRaises(org.Conflict):
            self.apply()

    def test_mail(self):
        import asyncio
        self.apply()
        delivery = workflows.store(workflows.Intake([("invoice.txt", b"Rechnung")],
                                   {"Subject": "Versicherung"}, "Versicherungsnummer A123", is_email=True),
                                   workflows.Workflow(organise=True, index=True, tags=["Test"]))
        manifest = json.loads((delivery / "manifest.json").read_text())
        with self.assertRaises(org.Conflict):
            self.apply("rewind")
        with patch("backend.ollama.embedding_model", return_value="test"):
            asyncio.run(workflows.execute(delivery, manifest))
        org.scan(set(manifest["managed"]["files"].values()))
        self.assertIn("A123", self.ask.call_args.args[0]["email"])
        key = manifest["documents"][0]["documentId"]
        self.assertEqual(rag.document_path(key), self.dest / "invoice.txt")
        self.apply("rewind")
        self.assertEqual(rag.get_document(key)["emailId"], delivery.name)
        self.assertEqual(rag.get_document(key)["tags"], ["Test"])
        self.assertEqual(rag.document_path(key).read_bytes(), b"Rechnung")
