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

    def test_chat_save_before_organisation(self):
        from fastapi.testclient import TestClient
        from backend.main import app

        client = TestClient(app)
        url = "/api/organisation/import"
        files = {"file": ("chat.txt", b"Chat document", "text/plain")}
        headers = {"X-Import": "permanent"}
        target = self.root / "chat.txt"
        self.assertEqual(client.post(url, files=files, headers=headers,
                                     data={"expectedFolder": "stale"}).status_code, 409)
        self.assertFalse(target.exists())
        result = client.post(url, files=files, headers=headers,
                             data={"expectedFolder": rag._catalog["folders"][0]})
        self.assertEqual(result.status_code, 200)
        self.assertFalse(result.json()["active"])
        self.assertEqual(target.read_bytes(), b"Chat document")
        self.assertEqual(len(rag.list_documents()), 2)
        self.assertEqual(client.post(url, files=files, headers=headers).status_code, 409)
        self.assertEqual(self.ask.call_count, 0)
        self.apply()
        self.apply("rewind")
        self.assertTrue(target.is_file())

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

    def test_paused_monitor_and_late_files(self):
        self.apply()
        org.automatic(False)
        incoming = self.root / "incoming"
        incoming.mkdir()
        (incoming / "late.txt").write_text("Noch nicht zugeordnet")
        org.scan({"incoming/late.txt"})
        self.assertEqual(self.ask.call_count, 1)
        self.apply("rewind")
        self.assertEqual((self.root / "New Documents/incoming/late.txt").read_text(), "Noch nicht zugeordnet")
        self.assertTrue(self.file.is_file())

    def test_rewind_collision_fails_before_moving(self):
        self.apply()
        org.upload("extra.txt", b"New")
        self.file.parent.mkdir()
        self.file.write_text("Another document")
        with self.assertRaises(org.Conflict):
            self.apply("rewind")
        self.assertEqual(self.file.read_text(), "Another document")
        self.assertTrue((self.dest / "policy.txt").exists())
        self.assertEqual((self.dest / "extra.txt").read_text(), "New")

    def test_monitor_and_id_after_rebuild(self):
        import os
        self.apply()
        direct = self.root / "new.txt"
        direct.write_text("New statement")
        os.utime(direct, (1000, 1000))
        org.scan()
        org.scan()
        self.assertEqual(self.ask.call_count, 2)
        keys = [d["id"] for d in rag._catalog["documents"]]
        rag.build_index([str(self.root)], 400, "test")
        self.assertCountEqual(keys, [d["id"] for d in rag._catalog["documents"]])
        self.apply("rewind")
        self.assertTrue(self.file.exists())

    def test_resume_rewind_and_reject_wrong_token(self):
        self.apply()
        org.upload("new.txt", b"New")
        plan = org.preview("rewind", "", False)
        with patch.object(rag, "relocate", side_effect=OSError("interrupted")):
            with self.assertRaises(OSError):
                org.confirm(plan["id"])
        self.configure()
        with self.assertRaises(org.Conflict):
            org.confirm("another-operation")
        org.confirm(plan["id"])
        self.assertTrue(self.file.is_file())
        self.assertEqual(len(list(self.root.rglob("new.txt"))), 1)
        self.assertFalse(org.status()["active"])

    def test_no_hardlink_support(self):
        with patch("os.link", side_effect=OSError("disabled")):
            with self.assertRaises(org.Conflict):
                self.apply()
        self.assertIsNone(org.status()["pending"])
        self.assertTrue(self.file.is_file())

    def test_reject_outside_upload_and_changed_root(self):
        self.apply()
        with self.assertRaises(org.Conflict):
            org.upload("../outside.txt", b"New")
        self.assertFalse((self.base / "outside.txt").exists())
        with self.assertRaises(org.Conflict):
            rag.build_index([str(self.base)], 400, "test")

    def test_api_paused_upload_and_rewind_without_schema(self):
        from fastapi.testclient import TestClient
        from backend.main import app

        client = TestClient(app, base_url="http://localhost")
        url = "/api/organisation"
        plan = client.post(url + "/preview", json={"action": "organise", "model": "test", "automatic": False})
        self.assertEqual(plan.status_code, 200)
        result = client.post(url + "/confirm", json={"id": plan.json()["id"]})
        self.assertTrue(result.json()["active"])
        files = {"file": ("keep.txt", b"Keep this", "text/plain")}
        self.assertEqual(client.post(url + "/import", files=files).status_code, 422)
        self.assertEqual(client.post(url + "/import", files=files,
                                     headers={"X-Import": "permanent"}).status_code, 200)
        self.assertTrue((self.root / "keep.txt").is_file())
        self.assertEqual(self.ask.call_count, 1)
        with patch("backend.categories.SCHEMA", self.base / "missing"):
            self.assertTrue(client.get(url).json()["active"])
            self.apply("rewind")
        self.assertEqual((self.root / "New Documents/keep.txt").read_bytes(), b"Keep this")

    def test_overlapping_index_roots(self):
        folders = [str(self.root), str(self.file.parent)]
        rag.build_index(folders, 400, "test")
        with self.assertRaisesRegex(org.Conflict, "überschneiden"):
            self.apply()
        self.assertTrue(self.file.is_file())
        rag.build_index(folders[:1], 400, "test")
        self.apply()
        with self.assertRaisesRegex(org.Conflict, "überschneiden"):
            rag.build_index([str(self.root), str(self.dest)], 400, "test")

    def test_schema_validation(self):
        schema = Schema()
        self.assertEqual(schema.resolve("insurance"), schema.fallback)
        self.assertEqual(schema.resolve(["arbitrary"]), schema.fallback)
        path = self.base / "schema.json"
        schema.data["categories"][0]["name"] = "../outside"
        path.write_text(json.dumps(schema.data))
        with self.assertRaises(ValueError):
            Schema(path)


class ClassificationTests(unittest.TestCase):
    def test_ollama_contract(self):
        import httpx
        schema = Schema()
        seen = []

        def respond(request):
            if request.url.path == "/api/tags":
                return httpx.Response(200, json={"models": [{"name": "local", "capabilities": ["completion"]}]})
            self.assertEqual(request.url.path, "/api/chat")
            seen.append(json.loads(request.content))
            return httpx.Response(200, json={"message": {"content": '{"categoryId":"../../escape"}'}})

        client = httpx.AsyncClient(base_url="http://localhost:11434", transport=httpx.MockTransport(respond))
        record = {"name": "invoice.txt", "tags": ["Rechnung"], "pageText": [{"paragraphs": ["Dokument"]}]}
        with patch("backend.categories.httpx.AsyncClient", return_value=client):
            self.assertEqual(schema.classify(record, "Mailinhalt", "local", ""), schema.fallback)
        payload = seen[0]
        self.assertEqual(set(payload["format"]["properties"]["categoryId"]["enum"]), set(schema.paths))
        self.assertIn("prefer_subject_over_document_type", payload["messages"][0]["content"])
        self.assertIn("Krankenversicherung", payload["messages"][0]["content"])
        self.assertIn("Mailinhalt", payload["messages"][1]["content"])
