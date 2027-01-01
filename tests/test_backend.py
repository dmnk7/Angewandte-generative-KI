import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx
from langchain_core.embeddings import DeterministicFakeEmbedding

from backend import diagnostics, main, rag


class ChatTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.api = await self.enterAsyncContext(httpx.AsyncClient(
            transport=httpx.ASGITransport(app=main.app), base_url="http://test"))
        self.calls = []
        self.tags = [{"name": "example:7b", "size": 2000000000}]
        self.output = [
            {"message": {"thinking": "private", "content": "Grü"}},
            {"message": {"content": "ße"}, "done": True, "eval_count": 4, "total_duration": 5000000},
        ]
        self.payload = {
            "model": "example:7b", "temperature": 0.4,
            "messages": [{"role": "user", "content": "Hallo"},
                         {"role": "assistant", "content": "Hi"},
                         {"role": "user", "content": "Wie geht es dir?"}],
        }
        self.enterContext(patch.object(main, "BASE_URL", "http://localhost:11434"))
        self.enterContext(patch.object(main, "client", lambda: httpx.AsyncClient(
            base_url=main.BASE_URL, transport=httpx.MockTransport(self.ollama))))
        self.data = self.enterContext(tempfile.TemporaryDirectory())
        rag.configure(Path(self.data), embeddings=None)

    def ollama(self, request):
        self.calls.append(request)
        if request.url.path == "/api/tags":
            if self.tags is None:
                raise httpx.ConnectError("offline")
            return httpx.Response(200, json={"models": self.tags})
        if request.url.path == "/api/show":
            return httpx.Response(200, json={"capabilities": ["completion"]})
        self.assertEqual(request.url.path, "/api/chat")
        return httpx.Response(200, text="\n".join(map(json.dumps, self.output)))

    async def chat(self):
        response = await self.api.post("/api/chat", json=self.payload)
        self.assertEqual(response.status_code, 200)
        return [json.loads(line) for line in response.text.splitlines()]

    async def test_diagnostics(self):
        self.enterContext(patch.object(diagnostics, "enabled", True))
        self.addCleanup(diagnostics.recent.clear)
        sources = [dict(marker=1, docId="doc-1", page=2, name="<file>.pdf",
                        text="secret text", snippet="secret snippet")]
        self.output.insert(0, {"message": {"thinking": "private"}})
        with patch.object(rag, "retrieve_sources", return_value=sources):
            events = await self.chat()
        self.assertEqual([e["type"] for e in events], ["delta", "delta", "done"])
        with rag._lock:
            page = (await diagnostics.dashboard()).body.decode()
        for value in ("Ollama /api/chat: system → user → assistant → user", "Index gerade belegt", "Ollama sendet Denkschritte", "Antworttext empfangen",
                      "&lt;file&gt;.pdf (doc-1) · S. 2", "0 zitierte Quellen"):
            self.assertIn(value, page)
        for value in ("secret", "private", "Wie geht es dir?", "<file>", "Grü"):
            self.assertNotIn(value, page)

    async def test_inventory(self):
        docs = [dict(name=f"{i}.pdf", id=str(i), status="indexed", chunks=2) for i in range(7)]
        with patch.object(rag, "_catalog", {"documents": docs, "chunks": 14}):
            page = (await diagnostics.dashboard()).body.decode()
        self.assertIn("7/7 indexiert · 14 Abschnitte", page)
        self.assertEqual(page.count(".pdf ("), 7)

    async def test_discovery(self):
        self.tags.extend([{"name": "vector", "capabilities": ["embedding"]},
                          {"name": "remote", "remote_host": "example.org"}])
        self.assertEqual((await self.api.get("/api/models")).json()["models"],
                         [{"id": "example:7b", "label": "example:7b", "size": "2.0 GB"}])
        self.tags = []
        self.assertEqual((await self.api.get("/api/models")).json(), {"models": []})
        self.assertEqual((await self.chat())[0]["type"], "error")
        self.assertFalse(any(call.url.path == "/api/chat" for call in self.calls))

    async def test_generation_controls(self):
        self.tags[0]["capabilities"] = ["completion", "thinking"]
        await self.chat()
        self.assertIs(json.loads(self.calls[-1].content)["think"], False)
        self.payload.update(thinking=True, maxTokens=512, progress=True)
        self.output[:0] = [{"message": {"thinking": "hidden"}}] * 2
        self.output[-1]["done_reason"] = "length"
        events = await self.chat()
        payload = json.loads(self.calls[-1].content)
        self.assertTrue(payload["think"])
        self.assertEqual(payload["options"]["num_predict"], 512)
        self.assertEqual([e["type"] for e in events], ["status"] * 4 + ["delta", "delta", "done"])
        self.assertTrue(events[-1]["limited"])
        self.assertNotIn("hidden", str(events))
        self.payload["maxTokens"] = 0
        self.assertEqual((await self.api.post("/api/chat", json=self.payload)).status_code, 422)

    async def test_stream_and_history(self):
        self.assertEqual(await self.chat(), [
            {"type": "delta", "content": "Grü"}, {"type": "delta", "content": "ße"},
            {"type": "done", "model": "example:7b", "tokens": 4, "durationMs": 5, "sources": []},
        ])
        self.assertEqual(json.loads(self.calls[-1].content), {
            "model": "example:7b", "messages": self.payload["messages"],
            "stream": True, "options": {"temperature": 0.4, "num_ctx": main.CONTEXT_TOKENS, "num_predict": 2048},
        })
        self.payload["messages"] = self.payload["messages"][-1:]
        await self.chat()
        self.assertEqual(len(json.loads(self.calls[-1].content)["messages"]), 1)

    async def test_only_current_citations_become_source_cards(self):
        candidates = [
            {"marker": n, "docId": f"doc-{n}", "page": 1, "name": f"Datei{n}.pdf",
             "text": f"Volltext {n}", "snippet": f"Auszug {n}"}
            for n in range(1, 4)
        ]
        self.payload["topK"] = 1  # alte Clients dürfen die interne Suche nicht einschränken
        self.payload["messages"][1]["content"] = "Frühere Antwort [1]"
        self.output = [
            {"message": {"content": "Laut ["}},
            {"message": {"content": "2"}},
            {"message": {"content": "] sind es 10 Stück [2]."}, "done": True},
        ]
        with patch.object(rag, "retrieve_sources", return_value=candidates) as search:
            events = await self.chat()
        search.assert_called_once_with("Wie geht es dir?", 5, follow_up=None, debug=None)
        context = json.loads(self.calls[-1].content)["messages"][-1]["content"]
        for candidate in candidates:
            self.assertIn(candidate["text"], context)
        self.assertEqual([event["content"] for event in events[:-1]], ["Laut [", "2", "] sind es 10 Stück [2]."])
        self.assertEqual(events[-1]["sources"], [
            {"marker": 2, "docId": "doc-2", "page": 1, "snippet": "Auszug 2"},
        ])

    def test_citation_groups_and_missing_references(self):
        candidates = [{"marker": n} for n in range(1, 4)]
        for text in ("Keine Angabe.", "10 Stück, 2 kg", "Unbekannt [99]", "Unvollständig [1"):
            self.assertEqual(rag.cited_sources(candidates, text), [])
        for text in ("[1, 3]", "**[1]** [3] [3]", "[1][3][99]"):
            self.assertEqual(rag.cited_sources(candidates, text), [candidates[0], candidates[2]])

    def invoice_history(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        (root / "handel.txt").write_text("Moritz Mustermann GmbH\n10 Rasenmäher\nSumme 12.083,20 €", encoding="utf-8")
        (root / "dienst.txt").write_text("Sabine ABC\nRechnung AB-123\nRasen gemäht\nSumme 107,00 €", encoding="utf-8")
        (root / "steuerbescheid.txt").write_text("Michael Muster\nArbeitslohn 28.000 €", encoding="utf-8")
        rag.configure(self.data, embeddings=DeterministicFakeEmbedding(size=32))
        rag.build_index([str(root)], 400, "test")
        doc_id = next(d["id"] for d in rag.list_documents() if d["name"] == "handel.txt")
        return [
            {"role": "user", "content": "Was hat Moritz Mustermann GmbH gekauft?"},
            {"role": "assistant", "content": "10 Rasenmäher [2]",
             "sources": [{"docId": doc_id, "page": 1, "snippet": "Kein vertrauenswürdiger Kontext"}]},
        ]

    async def test_follow_up_uses_indexed_source_not_previous_marker_or_client_text(self):
        history = self.invoice_history()
        self.payload["messages"] = [*history, {"role": "user", "content": "und wie viel hat das alles gekostet?"}]
        self.output = [{"message": {"content": "12.083,20 € [1]"}, "done": True}]
        events = await self.chat()
        self.assertEqual(sum(call.url.path == "/api/chat" for call in self.calls), 1)
        messages = json.loads(self.calls[-1].content)["messages"]
        self.assertTrue(all(set(m) == {"role", "content"} for m in messages))
        self.assertNotIn("[2]", messages[-2]["content"])
        self.assertNotIn("Kein vertrauenswürdiger Kontext", str(messages))
        self.assertIn("12.083,20 €", messages[-1]["content"])
        self.assertNotIn("107,00 €", messages[-1]["content"])
        self.assertEqual([s["docId"] for s in events[-1]["sources"]], [history[1]["sources"][0]["docId"]])

    async def test_correction_reaches_embedding_and_chat_without_old_citations(self):
        history = self.invoice_history()
        question = "Nein, ich meinte den Gesamtbetrag."
        self.payload["messages"] = [*history, {"role": "user", "content": question}]
        with patch.object(rag._store, "similarity_search_with_score",
                          wraps=rag._store.similarity_search_with_score) as vector:
            await self.chat()
        query = vector.call_args.args[0]
        self.assertIn(history[0]["content"], query)
        self.assertIn("10 Rasenmäher", query)
        self.assertNotIn("[2]", query)
        self.assertTrue(query.endswith(question))
        messages = json.loads(self.calls[-1].content)["messages"]
        self.assertEqual([m["role"] for m in messages], ["system", "user", "assistant", "user"])
        self.assertIn("10 Rasenmäher", messages[2]["content"])
        self.assertIn("handel.txt", messages[-1]["content"])
        self.assertNotIn("dienst.txt", messages[-1]["content"])

    async def test_corrected_identifier_preserves_field_and_releases_old_document(self):
        history = self.invoice_history()
        history[0]["content"] = "Gesamtbetrag der Rechnung XY-999?"
        question = {"role": "user", "content": "Korrektur: AB-123"}
        request = main.ChatRequest(model="test", messages=[*history, question])
        with patch.object(rag._store, "similarity_search_with_score",
                          wraps=rag._store.similarity_search_with_score) as vector:
            messages, sources = main.prepare_chat(request)
        self.assertIn("Letzte Nutzerfrage: Gesamtbetrag", messages[-1]["content"])
        self.assertIn("Aktuelle Korrektur: Korrektur: AB-123", messages[-1]["content"])
        query = vector.call_args.args[0]
        self.assertIn("Gesamtbetrag", query)
        self.assertIn("AB-123", query)
        self.assertNotIn("XY-999", query)
        self.assertNotIn("Rasenmäher", query)
        self.assertEqual(rag.get_document(sources[0]["docId"])["name"], "dienst.txt")

    async def test_uncited_clarification_and_explicit_new_topic(self):
        history = self.invoice_history()
        history[1].pop("sources")
        for text, expected in [("No, I meant the price.", True), ("Gültig bis?", True),
                               ("Neues Thema: Was ist der Arbeitslohn?", False)]:
            request = main.ChatRequest(model="test", messages=[*history, {"role": "user", "content": text}])
            debug = []
            with patch.object(rag._store, "similarity_search_with_score",
                              wraps=rag._store.similarity_search_with_score) as vector:
                main.prepare_chat(request, debug)
            self.assertEqual("10 Rasenmäher" in vector.call_args.args[0], expected)
            self.assertEqual("mit Verlauf" in debug[0], expected)

    async def test_topic_changes_do_not_lock_the_chat_to_the_first_invoice(self):
        history = self.invoice_history()
        for question, expected in (
            ("Wer hat die Rechnung ausgestellt?", "handel.txt"),
            ("Und wie viel hat Sabine ABC bezahlt?", "dienst.txt"),
            ("Wie hoch ist der Arbeitslohn von Michael Muster?", "steuerbescheid.txt"),
            ("Und wie hoch ist der Betrag der Rechnung AB-123?", "dienst.txt"),
        ):
            with self.subTest(question=question):
                request = main.ChatRequest(model="test", messages=[*history, {"role": "user", "content": question}])
                _, sources = main.prepare_chat(request)
                self.assertEqual(rag.get_document(sources[0]["docId"])["name"], expected)

    async def test_multiple_turns_and_missing_or_stale_sources(self):
        history = self.invoice_history()
        question = {"role": "user", "content": "Und wie viel hat das alles gekostet?"}
        intermediate = [{"role": "user", "content": "Und wann war das?"},
                        {"role": "assistant", "content": "Das Datum fehlt."}]
        request = main.ChatRequest(model="test", messages=[*history, *intermediate, question])
        _, sources = main.prepare_chat(request)
        self.assertEqual([s["docId"] for s in sources], [history[1]["sources"][0]["docId"]])

        switch = [{"role": "user", "content": "Und wie viel wurde Sabine ABC insgesamt berechnet?"},
                  {"role": "assistant", "content": "Insgesamt 107,00 €."}]
        request = main.ChatRequest(model="test", messages=[*history, *switch, {"role": "user", "content": "Und wann?"}])
        _, sources = main.prepare_chat(request)
        self.assertEqual(rag.get_document(sources[0]["docId"])["name"], "dienst.txt")

        history[1].pop("sources")
        _, sources = main.prepare_chat(main.ChatRequest(model="test", messages=[*history, question]))
        self.assertEqual(rag.get_document(sources[0]["docId"])["name"], "handel.txt")
        history[1]["sources"] = [{"docId": "nicht-mehr-indexiert", "page": 1}]
        _, stale = main.prepare_chat(main.ChatRequest(model="test", messages=[*history, question]))
        _, fresh = main.prepare_chat(main.ChatRequest(model="test", messages=[question]))
        self.assertEqual(stale, fresh)

    async def test_external_endpoint(self):
        main.BASE_URL = "http://external.example:11434"
        self.assertEqual((await self.api.get("/api/models")).status_code, 403)
        self.assertEqual((await self.api.post("/api/chat", json=self.payload)).status_code, 403)
        self.assertFalse(self.calls)
        self.payload["localOnly"] = False
        self.assertEqual((await self.chat())[-1]["type"], "done")
        self.assertEqual(self.calls[-1].url.host, "external.example")

    async def test_errors(self):
        self.output.pop()
        self.assertEqual((await self.chat())[-1]["type"], "error")
        self.output.append({"error": "failed"})
        self.assertEqual((await self.chat())[-1]["type"], "error")
        self.tags = None
        self.assertEqual((await self.api.get("/api/models")).status_code, 502)
        self.assertEqual((await self.chat())[0]["type"], "error")

    async def test_reject_invalid_request(self):
        self.payload["messages"] = [{"role": "system", "content": "test"}]
        self.assertEqual((await self.api.post("/api/chat", json=self.payload)).status_code, 422)
        self.assertFalse(self.calls)

    async def test_direct_upload_is_temporary_and_uses_page_citations(self):
        response = await self.api.post("/api/documents", files={"file": ("Code.txt", "Code: 157")})
        self.assertEqual(response.status_code, 200)
        doc = response.json()
        self.assertEqual(doc["pages"], ["Code: 157"])
        self.assertEqual((await self.api.get("/api/documents")).json()["documents"], [])
        self.payload["attachment"] = doc
        self.output = [{"message": {"content": "157 [1]"}, "done": True}]
        with patch.object(rag, "retrieve_sources", side_effect=AssertionError("unexpected retrieval")):
            done = (await self.chat())[-1]
        self.assertEqual(done["sources"][0]["docId"], doc["id"])
        self.assertEqual(done["sources"][0]["page"], 1)
        messages = json.loads(self.calls[-1].content)["messages"]
        self.assertEqual(messages[1:-1], self.payload["messages"][:-1])
        message = messages[-1]
        self.assertIn("Code: 157", message["content"])
        self.assertNotIn("images", message)

    async def test_direct_pdf_vision_and_text_fallback(self):
        import base64
        import io
        from PIL import Image

        file = io.BytesIO()
        Image.new("RGB", (200, 200), "blue").save(file, format="PDF")
        response = await self.api.post("/api/documents", files={"file": ("Scan.pdf", file.getvalue())})
        self.assertEqual(response.status_code, 200)
        doc = response.json()
        self.assertTrue(base64.b64decode(doc["images"][0]).startswith(b"\x89PNG"))
        self.payload["attachment"] = doc
        self.tags[0]["capabilities"] = ["completion", "vision"]
        self.assertEqual((await self.chat())[-1]["type"], "done")
        messages = json.loads(self.calls[-1].content)["messages"]
        self.assertEqual(messages[-1]["images"], doc["images"])
        self.assertFalse(any("images" in m for m in messages[:-1]))
        self.tags[0]["capabilities"] = ["completion"]
        doc["pages"] = [""]
        self.assertEqual((await self.chat())[0]["type"], "error")
        doc["pages"] = ["Text"]
        self.assertEqual((await self.chat())[-1]["type"], "done")
        self.assertNotIn("images", json.loads(self.calls[-1].content)["messages"][-1])

    async def test_invalid_uploads(self):
        for name, body, status in [("bad.pdf", b"broken", 422), ("other.zip", b"zip", 415),
                                   ("large.txt", b"a" * 24001, 413), ("empty.txt", b"", 422)]:
            response = await self.api.post("/api/documents", files={"file": (name, body)})
            self.assertEqual(response.status_code, status)

    async def test_configurable_upload_limits(self):
        async def send(params, filename="test.txt", content=b"a" * 25000):
            return await self.api.post("/api/documents", params=params, files={"file": (filename, content)})

        self.assertEqual((await send({"chars": 25000})).status_code, 200)
        self.assertEqual((await send({"chars": 24999})).status_code, 413)
        self.assertEqual((await send({"fileMiB": 1}, content=b"a" * 1048577)).status_code, 413)
        self.assertEqual((await send({"pages": 0})).status_code, 422)
        self.assertEqual((await send({"pixels": 99999})).status_code, 422)

        import io
        import base64
        from PIL import Image
        page = Image.effect_noise((800, 800), 100).convert("RGB")
        file = io.BytesIO()
        page.save(file, format="PDF", save_all=True, append_images=[page])
        pdf = file.getvalue()
        with patch("backend.pdf_text.Vision", None):
            self.assertEqual((await send({"pages": 1}, "two.pdf", pdf)).status_code, 413)
            self.assertEqual((await send({"imageMB": 1}, "two.pdf", pdf)).status_code, 413)
            doc = (await send({"pixels": 512}, "two.pdf", pdf)).json()
        self.assertEqual(Image.open(io.BytesIO(base64.b64decode(doc["images"][0]))).size, (512, 512))
        self.tags[0]["capabilities"] = ["completion", "vision", "thinking"]
        self.payload.update(attachment=doc, contextTokens=4096, thinking=True)
        self.assertEqual((await self.chat())[-1]["type"], "done")
        self.assertEqual(json.loads(self.calls[-1].content)["options"]["num_ctx"], 4096)
        self.assertTrue(json.loads(self.calls[-1].content)["think"])
        self.payload["contextTokens"] = 0
        self.assertEqual((await self.api.post("/api/chat", json=self.payload)).status_code, 422)

    async def test_pdf_modes(self):
        from test_rag import write_pdf
        path = Path(self.data) / "plain.pdf"
        write_pdf(path, "Invoice 123")
        for mode, expected in [("auto", []), ("text", []), ("vision", [1])]:
            response = await self.api.post("/api/documents", params={"pdfMode": mode},
                                           files={"file": (path.name, path.read_bytes())})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()["imagePages"], expected)
            self.assertIn("Invoice", response.json()["pages"][0])
        scan = Path(__file__).parent / "manual" / "shape.pdf"
        response = await self.api.post("/api/documents?pdfMode=text", files={"file": ("scan.pdf", scan.read_bytes())})
        self.assertEqual(response.status_code, 422)

    async def test_auto_associates_images_with_original_page_numbers(self):
        import io
        import pypdfium2 as pdfium
        from test_rag import write_pdf

        path = Path(self.data) / "plain.pdf"
        write_pdf(path, "Invoice 123")
        stream = io.BytesIO()
        with pdfium.PdfDocument(path) as mixed, pdfium.PdfDocument(Path(__file__).parent / "manual" / "shape.pdf") as scan:
            mixed.import_pages(scan)
            mixed.save(stream)
        with patch("backend.pdf_text.Vision", None):
            result = await self.api.post("/api/documents", files={"file": ("mix.pdf", stream.getvalue())})
        self.assertEqual(result.status_code, 200)
        doc = result.json()
        self.assertEqual(doc["imagePages"], [2])
        self.assertEqual(len(doc["images"]), 1)
        self.tags[0]["capabilities"] = ["completion", "vision"]
        self.payload["attachment"] = doc
        self.assertEqual((await self.chat())[-1]["type"], "done")
        self.assertIn("Seiten: 2", json.loads(self.calls[-1].content)["messages"][0]["content"])

    async def test_office_original_and_invalid_files(self):
        for suffix in ["docx", "odt", "xlsx", "ods"]:
            response = await self.api.post("/api/documents", files={"file": (f"bad.{suffix}", b"broken")})
            self.assertEqual(response.status_code, 422)
        path = Path(self.data) / "sheet.ods"
        path.write_bytes(b"sample")
        with patch.object(rag, "document_path", return_value=path):
            response = await self.api.get("/api/documents/sheet/file")
        self.assertEqual(response.headers["content-type"], "application/vnd.oasis.opendocument.spreadsheet")
        self.assertIn("attachment", response.headers["content-disposition"])
        self.assertEqual(response.content, b"sample")
