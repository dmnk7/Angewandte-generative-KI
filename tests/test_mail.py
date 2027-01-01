import asyncio
import json
import smtplib
import socket
import tempfile
import unittest
from email.message import EmailMessage
from pathlib import Path
from unittest.mock import patch

import httpx
from langchain_core.embeddings import DeterministicFakeEmbedding

from backend import main, mail, mail_routes, rag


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
        self.assertIn("Test body", intake.body)
        self.assertNotIn("hidden", intake.body)
        self.assertEqual(intake.files, [("datei.txt", b"Anlage")])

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
