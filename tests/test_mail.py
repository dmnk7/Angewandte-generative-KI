import asyncio
import json
import poplib
import smtplib
import socket
import tempfile
import unittest
from email.message import EmailMessage
from pathlib import Path
from unittest.mock import patch

import httpx
from langchain_core.embeddings import DeterministicFakeEmbedding

from backend import hybrid, main, mail, mail_routes, rag, workflows


class MailTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        rag.configure(self.root, embeddings=DeterministicFakeEmbedding(size=32))
        await self.enterAsyncContext(mail.lifespan(main.app))
        self.service = main.app.state.mail
        self.api = await self.enterAsyncContext(httpx.AsyncClient(
            transport=httpx.ASGITransport(app=main.app), base_url="http://test"))
        self.config = dict(enabled=True, routes=[
            dict(address="books@localhost", workflow={"storeOriginal": True, "includeBody": True,
                                                     "documentType": "Vertrag", "index": True}),
            dict(address="store@localhost", workflow={}),
        ])
        self.msg = EmailMessage()
        self.msg["From"] = "sender@localhost"
        self.msg["To"] = "store@localhost"
        self.msg["Subject"] = "Prüfung"
        self.msg.set_content("<p>Test body</p><script>hidden</script>", subtype="html")
        self.msg.add_attachment(b"Anlage", maintype="text", subtype="plain", filename="datei.txt")

    def test_forward_as_attachment(self):
        wrapper = EmailMessage()
        wrapper.set_content("Weiterleitung")
        wrapper.add_attachment(self.msg)
        intake = mail_routes.parse(wrapper.as_bytes(), "sender", "books@localhost")
        self.assertEqual(intake.metadata["originalSender"], "sender@localhost")
        self.assertEqual(intake.metadata["originalSubject"], "Prüfung")
        self.assertIn("Test body", intake.body)
        self.assertNotIn("hidden", intake.body)
        self.assertEqual(intake.files, [("datei.txt", b"Anlage")])

    async def test_one_email_for_multiple_files_and_separate_citations(self):
        message = EmailMessage()
        message["From"] = "Forwarder <local@localhost>"
        message["Subject"] = "Unterlagen"
        message["Date"] = "Wed, 01 Jan 2025 13:15:00 +0100"
        message.set_content("Vertrag BRAVO-7527 über 49 EUR.\n\nAnfang der weitergeleiteten Nachricht:\n"
                            "Von: Alex <alex@example.org>\nDatum: 31.12.2024 12:00\nBetreff: Buchung")
        for n in (1, 2):
            message.add_attachment(f"Anlage DELTA-{7000+n}".encode(), maintype="text",
                                   subtype="plain", filename=f"file{n}.txt")
        intake = mail_routes.parse(message.as_bytes(), "local@localhost", "test@localhost")
        workflow = workflows.Workflow(index=True, storeOriginal=True, classify=True, extract=True, autoAssign=True)
        with patch("backend.ollama.embedding_model", return_value="test"):
            await self.service.accept(intake, workflow)
            await asyncio.gather(*self.service.tasks)
        delivery = Path(self.service.status()["recent"][0]["folder"])
        manifest = json.loads((delivery / "manifest.json").read_text())
        self.assertEqual(manifest["email"]["fields"]["amounts"], ["49 EUR"])
        self.assertEqual([d["amounts"] for d in manifest["documents"]], [[], []])
        self.assertEqual({d["emailId"] for d in manifest["documents"]}, {delivery.name})
        items = (await self.api.get("/api/documents")).json()["documents"]
        self.assertEqual(len(items), 3)
        source, = [d for d in items if d.get("email")]
        self.assertEqual({d["emailId"] for d in items}, {delivery.name})
        self.assertEqual(source["email"]["originalSender"], "Alex <alex@example.org>")
        self.assertEqual(source["email"]["originalDate"], "31.12.2024 12:00")
        self.assertIn("13:15", source["email"]["Date"])
        self.assertEqual(source["email"]["received"], manifest["created"])
        self.assertTrue(all(d["tags"] == ["Vertrag"] for d in items))
        self.assertEqual(sum("BRAVO-7527" in str(d["pageText"]) for d in items), 1)
        download = await self.api.get("/api/documents/" + source["id"] + "/original-email")
        self.assertEqual(download.content, intake.original)
        self.assertIn("attachment", download.headers["content-disposition"])
        results = rag.retrieve_sources("BRAVO-7527", 1)
        self.assertEqual(results[0]["docId"], source["id"])
        self.assertEqual(len(results), 3)
        results = rag.retrieve_sources("DELTA-7001", 1)
        self.assertIn("DELTA-7001", results[0]["text"])
        self.assertIn("Anhang zu E-Mail", results[0]["locator"])
        self.assertIn("BRAVO-7527", results[1]["text"])
        self.assertEqual(results[1]["docId"], source["id"])
        follow = hybrid.FollowUp("DELTA-7001", ((results[0]["docId"], 1),))
        self.assertEqual(rag.retrieve_sources("Und BRAVO-7527?", 1, follow_up=follow)[0]["docId"], source["id"])
        payload = main.ChatRequest(model="test", messages=[{"role": "user", "content": "DELTA-7001?"}])
        messages, sources = main.prepare_chat(payload)
        self.assertEqual(messages[-1]["content"].count("BRAVO-7527"), 1)
        self.assertEqual(len({s["marker"] for s in sources}), 3)
        folder = self.root / "folder"
        folder.mkdir()
        rag.build_index([str(folder)], 400, "test")
        self.assertEqual(len(rag.retrieve_sources("DELTA-7001", 1)), 2)

    async def test_store_only_preserves_link_without_index_or_original(self):
        intake = mail_routes.parse(self.msg.as_bytes(), "sender", "store@localhost")
        await self.service.accept(intake, workflows.Workflow())
        await asyncio.gather(*self.service.tasks)
        delivery = Path(self.service.status()["recent"][0]["folder"])
        manifest = json.loads((delivery / "manifest.json").read_text())
        self.assertEqual(manifest["documents"][0]["emailId"], manifest["email"]["id"])
        self.assertFalse(manifest["email"]["original"])
        self.assertIn("Test body", (delivery / manifest["email"]["bodyFile"]).read_text())
        self.assertEqual(rag.list_documents(), [])

    async def test_validation(self):
        self.assertFalse((await self.api.get("/api/mail")).json()["running"])
        for invalid in [dict(host="0.0.0.0"), dict(port=65536), dict(routes=[]),
                        dict(routes=self.config["routes"] * 2)]:
            result = await self.api.put("/api/mail", json={**self.config, **invalid})
            self.assertEqual(result.status_code, 422)

    async def test_retry_without_resending(self):
        route = mail_routes.Settings(**self.config).routes[0]
        intake = mail_routes.parse(self.msg.as_bytes(), "sender", route.address)
        with patch("backend.ollama.embedding_model", return_value=None):
            await self.service.accept(intake, route.workflow)
            await asyncio.gather(*self.service.tasks)
        delivery = self.service.status()["recent"][0]
        self.assertIn("fehlgeschlagen", delivery["status"])
        self.assertTrue((Path(delivery["folder"]) / "original.eml").is_file())
        url = f"/api/mail/{delivery['id']}/retry"
        with patch("backend.ollama.embedding_model", return_value="test"):
            self.assertEqual((await self.api.post(url)).status_code, 200)
            await asyncio.gather(*self.service.tasks)
        self.assertEqual(self.service.status()["recent"][0]["status"], "indexiert")
        self.assertEqual((await self.api.post(url)).status_code, 409)
        self.assertEqual(len(rag.list_documents()), 2)

    async def test_empty_pop_account(self):
        for invalid in ({"popHost": "0.0.0.0"}, {"popPort": 0}, {**self.config, "popEnabled": True, "popPort": 1025}):
            self.assertEqual((await self.api.put("/api/mail", json=invalid)).status_code, 422)
        self.assertEqual(self.service.settings.popPort, 1110)
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        config = dict(popEnabled=True, popPort=port)
        response = await self.api.put("/api/mail", json=config)
        self.assertTrue(response.json()["popRunning"])
        self.assertFalse(response.json()["running"])

        def poll():
            client = poplib.POP3("127.0.0.1", port, timeout=4)
            try:
                self.assertIn("USER", client.capa())
                with self.assertRaises(poplib.error_proto):
                    client.stat()
                client.user("local")
                with self.assertRaises(poplib.error_proto):
                    client.pass_("wrong")
                client.user("local@localhost")
                client.pass_("local")
                self.assertEqual(client.stat(), (0, 0))
                self.assertEqual(client.list()[1], [])
                self.assertEqual(client.uidl()[1], [])
                for operation in (client.retr, client.dele, client.list, client.uidl):
                    with self.assertRaises(poplib.error_proto):
                        operation(1)
                client.noop()
                client.rset()
            finally:
                client.quit()

        await asyncio.to_thread(poll)
        reader, writer = await asyncio.open_connection("127.0.0.1", port)
        await reader.readline()
        writer.write(b"AUTH PLAIN AGxvY2FsAGxvY2Fs\r\nSTAT\r\n")
        self.assertTrue((await reader.readline()).startswith(b"+OK"))
        self.assertEqual(await reader.readline(), b"+OK 0 0\r\n")
        await self.api.put("/api/mail", json={})
        self.assertEqual(await asyncio.wait_for(reader.read(), 2), b"")
        writer.close()
        await writer.wait_closed()
        with self.assertRaises(OSError):
            await asyncio.open_connection("127.0.0.1", port)

    async def test_independent_restart_and_rollback(self):
        with socket.socket() as smtp, socket.socket() as pop:
            smtp.bind(("127.0.0.1", 0))
            pop.bind(("127.0.0.1", 0))
            config = dict(self.config, port=smtp.getsockname()[1], popEnabled=True, popPort=pop.getsockname()[1])
        self.assertEqual((await self.api.put("/api/mail", json=config)).status_code, 200)
        await self.service.close()
        with socket.socket() as busy:
            busy.bind(("127.0.0.1", config["popPort"]))
            busy.listen()
            restarted = mail.MailService()
            self.addAsyncCleanup(restarted.close)
            await restarted.start()
            self.assertTrue(restarted.status()["running"])
            self.assertIn("POP3", restarted.error)
            self.assertFalse(restarted.status()["popRunning"])
            with self.assertRaises(OSError):
                await restarted.configure(mail_routes.Settings(**config))
            self.assertTrue(restarted.status()["running"])
        await restarted.configure(mail_routes.Settings(**config))
        self.assertTrue(restarted.status()["popRunning"])
        reader, writer = await asyncio.open_connection("127.0.0.1", config["port"])
        self.assertTrue((await reader.readline()).startswith(b"220"))
        await asyncio.wait_for(restarted.configure(mail_routes.Settings()), 3)
        self.assertEqual(await reader.read(), b"")
        writer.close()
        await writer.wait_closed()

    async def test_smtp_delivery(self):
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = self.config["port"] = sock.getsockname()[1]
            sock.listen()
            self.assertEqual((await self.api.put("/api/mail", json=self.config)).status_code, 409)
        result = await self.api.put("/api/mail", json=self.config)
        self.assertTrue(result.json()["running"], result.text)

        def deliver():
            with smtplib.SMTP("127.0.0.1", port, timeout=5) as smtp:
                with self.assertRaises(smtplib.SMTPRecipientsRefused) as refused:
                    smtp.send_message(self.msg, to_addrs=["unknown@example.org"])
                self.assertEqual(refused.exception.recipients["unknown@example.org"][0], 550)
                smtp.send_message(self.msg, to_addrs=["BOOKS@localhost"])
                smtp.send_message(self.msg, to_addrs=["store@localhost"])

        with patch("backend.ollama.embedding_model", return_value="test") as model:
            await asyncio.to_thread(deliver)
            await asyncio.gather(*self.service.tasks)
            model.assert_awaited_once()
        data = (await self.api.get("/api/mail")).json()
        self.assertEqual([x["status"] for x in data["recent"]], ["gespeichert", "indexiert"])
        path = Path(data["recent"][1]["folder"])
        self.assertTrue((path / "original.eml").exists())
        self.assertEqual(json.loads((path / "manifest.json").read_text())["metadata"]["Subject"], "Prüfung")
        self.assertEqual(len(rag.list_documents()), 2)
        self.assertTrue(all(d["tags"] == ["Vertrag"] for d in rag.list_documents()))
        await self.service.close()
        restarted = mail.MailService()
        await restarted.start()
        self.assertTrue(restarted.status()["running"])
        await restarted.configure(mail_routes.Settings())
        self.assertFalse(restarted.status()["running"])
        with self.assertRaises(OSError):
            await asyncio.open_connection("127.0.0.1", port)
