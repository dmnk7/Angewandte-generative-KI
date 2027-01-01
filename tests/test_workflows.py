import json
import tempfile
import unittest
from pathlib import Path

from langchain_core.embeddings import DeterministicFakeEmbedding

from backend import rag, workflows


class WorkflowTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        rag.configure(self.root / "data", embeddings=DeterministicFakeEmbedding(size=32))

    def test_import_extends_index_and_survives_rebuild(self):
        folder = self.root / "docs"
        folder.mkdir()
        (folder / "alt.txt").write_text("Alter Bestand")
        rag.build_index([str(folder)], 400, "test")
        rag.retrieve_sources("Alter Bestand", 1)
        intake = workflows.Intake([("a.txt", "Rechnung FA-3289 vom 11.02.2026 über 40 EUR".encode())], {})
        path = workflows.store(intake, workflows.Workflow(extract=True, autoAssign=True, classify=True,
                                                           index=True, tags=["Büro"], destination="Privat/Post"))
        manifest = json.loads((path / "manifest.json").read_text())
        records = workflows.process(path, manifest)
        self.assertTrue((path / "Rechnung/001-a.txt").is_file())
        self.assertEqual(manifest["documents"][0]["dates"], ["11.02.2026"])
        self.assertEqual(manifest["documents"][0]["amounts"], ["40 EUR"])
        rag.import_documents(records, "test")
        rag.import_documents(records, "test")
        self.assertEqual(rag.retrieve_sources("FA-3289", 1)[0]["name"], "001-a.txt")
        rag.build_index([str(folder)], 400, "test")
        self.assertEqual(rag.snapshot()["documents"], 2)
        self.assertEqual(rag.get_document(records[0]["id"])["tags"], ["Büro", "Rechnung"])

    def test_store_only_is_safe_and_does_not_index(self):
        for folder in ("../escape", "/tmp", "a/../b", "C:\\bad"):
            with self.assertRaises(ValueError):
                workflows.Workflow(destination=folder)
        intake = workflows.Intake([("../../note.txt", b"first"), ("note.txt", b"second"),
                                   ("run.cmd", b"third")], {}, "private", b"raw")
        path = workflows.store(intake, workflows.Workflow())
        manifest = json.loads((path / "manifest.json").read_text())
        self.assertEqual(workflows.process(path, manifest), [])
        self.assertEqual((path / "001-note.txt").read_bytes(), b"first")
        self.assertEqual((path / "002-note.txt").read_bytes(), b"second")
        self.assertTrue((path / "003-run.cmd.bin").exists())
        self.assertFalse((path / "original.eml").exists())
        self.assertEqual(rag.list_documents(), [])
