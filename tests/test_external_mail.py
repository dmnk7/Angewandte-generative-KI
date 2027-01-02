import asyncio
import json
import tempfile
import unittest
from contextlib import contextmanager
from email.message import EmailMessage
from pathlib import Path
from unittest.mock import Mock, patch

import httpx

from backend import mail, mail_protocols, main, rag
from backend.mail_protocols import Account, Imap, Pop


class ProtocolTests(unittest.TestCase):
    def test_readonly_imap(self):
        client = Mock()
        client.select.return_value = ("OK", [b"1"])
        client.response.return_value = ("UIDVALIDITY", [b"123"])
        client.uid.side_effect = [("OK", [b"26"]), ("OK", [(b"BODY[]", b"raw")])]
        account = Account(host="example.invalid", username="test", folder="My Folder")
        box = Imap(client, account, "dummy")
        client.select.assert_called_once_with('"My Folder"', readonly=True)
        self.assertEqual(box.identifiers(), [(account.message_key("26", "123"), b"26")])
        self.assertEqual(box.read(b"26"), b"raw")
        self.assertIn("BODY.PEEK[]", client.uid.call_args.args[2])
        self.assertNotEqual(account.message_key("26", "124"), account.message_key("26", "123"))
        self.assertNotEqual(account.model_copy(update={"folder": "Other"}).message_key("26", "123"),
                            account.message_key("26", "123"))

    def test_pop_uses_uidl_and_never_deletes(self):
        client = Mock()
        client.uidl.return_value = b"+OK", [b"8 stable-id"], 1
        client.list.return_value = b"+OK 8 10"
        client.retr.return_value = b"+OK", [b"raw"], 3
        account = Account(protocol="pop3", username="local")
        box = Pop(client, account, "dummy")
        self.assertEqual(box.identifiers(), [(account.message_key("stable-id"), 8)])
        self.assertEqual(box.read(8), b"raw\r\n")
        client.dele.assert_not_called()
        client.quit.assert_not_called()

    def test_tls_failure_before_login(self):
        for protocol, library, name, upgrade in [
            ("imap", "imaplib", "IMAP4", "starttls"), ("pop3", "poplib", "POP3", "stls"),
        ]:
            with patch(f"backend.mail_protocols.{library}.{name}") as constructor:
                client = constructor.return_value
                getattr(client, upgrade).side_effect = OSError()
                with self.assertRaises(OSError):
                    mail_protocols.test_connection(Account(protocol=protocol, tls="starttls"), "dummy")
                client.login.assert_not_called()
                client.user.assert_not_called()


class AccountTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        rag.configure(self.root)
        self.secrets = {}
        self.vault = Mock()
        self.vault.set_password.side_effect = lambda _, key, value: self.secrets.update({key: value})
        self.vault.get_password.side_effect = lambda _, key: self.secrets[key]
        self.vault.delete_password.side_effect = lambda _, key: self.secrets.pop(key)
        self.enterContext(patch("backend.credentials.native_backend", return_value=self.vault))
        await self.enterAsyncContext(mail.lifespan(main.app))
        self.service = main.app.state.mail
        self.api = await self.enterAsyncContext(httpx.AsyncClient(
            transport=httpx.ASGITransport(app=main.app), base_url="http://test"))
        self.settings = {"handlingEnabled": True, "mode": "external",
                         "account": {"host": "mail.example.invalid", "username": "demo", "interval": 30}}
        self.secret = "Only-in-keyring-xyz"
        message = EmailMessage()
        message.set_content("Test")
        message.add_attachment(b"Anlage", maintype="text", subtype="plain", filename="file.txt")
        self.box = Mock()
        self.box.identifiers.return_value = [("stable-id", 1)]
        self.box.read.return_value = message.as_bytes()

        @contextmanager
        def connect(account, secret):
            yield self.box
        self.enterContext(patch.object(mail_protocols, "connect", connect))

    async def wait_sync(self, service):
        for _ in range(200):
            if service.sync.status["state"] in ("ok", "error"):
                break
            await asyncio.sleep(.01)
        self.assertEqual(service.sync.status["state"], "ok")

    async def test_sync_cache_restart_rotation_and_removal(self):
        response = await self.api.put("/api/mail", json={**self.settings, "password": self.secret})
        self.assertEqual(response.status_code, 200)
        self.assertNotIn(self.secret, response.text)
        self.assertFalse(response.json()["running"] or response.json()["popRunning"])
        await self.wait_sync(self.service)
        self.assertEqual(self.service.sync.status["imported"], 1)
        await self.service.sync.poll()
        self.vault.get_password.assert_not_called()
        self.box.read.assert_called_once()
        old = self.service.sync
        await self.service.close()
        self.assertIsNone(old.secret)
        restored = mail.MailService()
        await restored.start()
        self.addAsyncCleanup(restored.close)
        await self.wait_sync(restored)
        await restored.sync.poll()
        self.vault.get_password.assert_called_once()
        self.box.read.assert_called_once()
        self.assertEqual(len(restored.recent), 1)
        for file in self.root.rglob("*"):
            if file.is_file():
                self.assertNotIn(self.secret.encode(), file.read_bytes())
        await restored.close()
        await self.service.start()
        response = await self.api.put("/api/mail", json={**self.settings, "password": "replacement"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(list(self.secrets.values()), ["replacement"])
        response = await self.api.delete("/api/mail/credential")
        self.assertFalse(response.json()["hasCredential"])
        self.assertIsNone(self.service.sync)
        self.assertFalse(self.secrets)

    async def test_storage_failure_is_retried_and_credentials_are_not_logged(self):
        with patch("backend.workflows.store", side_effect=ValueError(self.secret)):
            await self.api.put("/api/mail", json={**self.settings, "password": self.secret})
            for _ in range(100):
                if self.service.sync.status["state"] == "error":
                    break
                await asyncio.sleep(.01)
            result = await self.api.get("/api/mail")
            self.assertNotIn(self.secret, result.text)
            self.assertEqual(result.json()["sync"]["state"], "error")
        await self.service.sync.poll()
        self.assertEqual(self.service.sync.status["imported"], 1)
        self.assertEqual(self.box.read.call_count, 2)

    async def test_no_matching_content_skips_only_that_message(self):
        self.box.identifiers.return_value = [("one", 1), ("two", 2)]
        self.box.read.side_effect = [b"Subject: Only text\r\n\r\nNo attachments", self.box.read.return_value]
        await self.api.put("/api/mail", json={**self.settings, "password": self.secret})
        await self.wait_sync(self.service)
        await self.service.sync.poll()
        self.assertEqual(self.service.sync.status["skipped"], 1)
        self.assertEqual(self.service.sync.status["imported"], 1)
        self.assertEqual(self.box.read.call_count, 2)

    async def test_switching_modes_and_disabling_all_listeners(self):
        import socket
        with socket.socket() as smtp, socket.socket() as pop:
            smtp.bind(("127.0.0.1", 0))
            pop.bind(("127.0.0.1", 0))
            config = dict(self.settings, mode="local", enabled=True, port=smtp.getsockname()[1],
                          popEnabled=True, popPort=pop.getsockname()[1],
                          routes=[{"address": "test@localhost", "workflow": {}}])
        await self.api.put("/api/mail", json=config)
        self.assertTrue(self.service.receiver and self.service.pop)
        await self.api.put("/api/mail", json={**config, "mode": "external", "password": self.secret})
        self.assertFalse(self.service.receiver or self.service.pop)
        await self.wait_sync(self.service)
        sync = self.service.sync
        await self.api.put("/api/mail", json=config)
        self.assertIsNone(sync.secret)
        self.assertTrue(self.service.receiver and self.service.pop)
        await self.api.put("/api/mail", json={**config, "handlingEnabled": False})
        self.assertFalse(self.service.receiver or self.service.pop or self.service.sync)

    async def test_safe_errors_and_test_without_save(self):
        data = {**self.settings, "password": self.secret}
        result = await self.api.post("/api/mail/test", json=data)
        self.assertEqual(result.status_code, 200)
        self.assertFalse(self.secrets)
        self.box.read.assert_not_called()
        with patch.object(mail_protocols, "test_connection", side_effect=ValueError(self.secret)):
            result = await self.api.post("/api/mail/test", json=data)
            self.assertNotIn(self.secret, result.text)
            self.assertEqual(result.status_code, 400)
        for malformed in [{**data, "invalid": True}, {**data, "account": {"password": self.secret}}]:
            response = await self.api.put("/api/mail", json=malformed)
            self.assertNotIn(self.secret, response.text)
            self.assertEqual(response.status_code, 422)
        self.service.vault.backend = None
        response = await self.api.put("/api/mail", json=data)
        self.assertEqual(response.status_code, 409)
        self.assertFalse((await self.api.get("/api/mail")).json()["secureStore"])
        self.assertFalse(self.service.config.exists())

    async def test_refresh_and_endpoint_binding(self):
        await self.api.put("/api/mail", json={**self.settings, "password": self.secret})
        account = self.settings["account"]
        account["interval"] = 60
        response = await self.api.put("/api/mail", json=self.settings)
        self.assertEqual(response.status_code, 200)
        self.vault.get_password.assert_called_once()
        account["host"] = "elsewhere.invalid"
        for call, url in [(self.api.post, "/api/mail/test"), (self.api.put, "/api/mail")]:
            result = await call(url, json=self.settings)
            self.assertEqual(result.status_code, 409)
        self.vault.get_password.assert_called_once()
        self.assertIsNotNone(self.service.sync)
        response = await self.api.put("/api/mail", json={**self.settings, "handlingEnabled": False})
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(self.service.sync)
