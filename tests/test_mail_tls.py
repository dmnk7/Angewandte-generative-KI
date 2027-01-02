"""Loopback protocol checks. The generated test CA is trusted only inside each test."""
import asyncio
import os
import shutil
import ssl
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from backend import mail_protocols


@unittest.skipUnless(shutil.which("openssl"), "Local TLS test requires the openssl command")
class LocalTlsTests(unittest.IsolatedAsyncioTestCase):
    @classmethod
    def setUpClass(cls):
        temp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(temp.cleanup)
        cls.cert = Path(temp.name) / "cert.pem"
        key = Path(temp.name) / "key.pem"
        subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
                        "-subj", "/CN=localhost", "-addext", "subjectAltName=IP:127.0.0.1",
                        "-keyout", str(key), "-out", str(cls.cert)], capture_output=True, check=True)
        cls.context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        cls.context.load_cert_chain(cls.cert, key)

    async def serve(self, reader, writer):
        self.writers.add(writer)
        try:
            imap = self.protocol == "imap"
            writer.write(b"* OK IMAP4rev1\r\n" if imap else b"+OK POP3\r\n")
            while line := await reader.readline():
                tag, _, command = line.strip().partition(b" ") if imap else (b"", b"", line.strip())
                verb = command.split()[0].upper()
                self.verbs.append(verb)
                if verb in (b"STARTTLS", b"STLS"):
                    writer.write(tag + b" OK Begin TLS\r\n" if imap else b"+OK Begin TLS\r\n")
                    await writer.drain()
                    await writer.start_tls(self.context)
                    continue
                if verb not in (b"CAPABILITY", b"CAPA") and not writer.get_extra_info("ssl_object"):
                    self.cleartext = True
                if imap:
                    if verb == b"CAPABILITY":
                        writer.write(b"* CAPABILITY IMAP4rev1 STARTTLS\r\n")
                    elif verb == b"EXAMINE":
                        writer.write(b"* 1 EXISTS\r\n* OK [UIDVALIDITY 42] Stable\r\n")
                    elif command.startswith(b"UID SEARCH"):
                        writer.write(b"* SEARCH 18\r\n")
                    elif command.startswith(b"UID FETCH 18 (BODY.PEEK[]"):
                        writer.write(b"* 1 FETCH (UID 18 BODY[]<0> {5}\r\nhello)\r\n")
                    elif verb != b"LOGIN":
                        writer.write(tag + b" BAD unexpected\r\n")
                        continue
                    writer.write(tag + b" OK completed\r\n")
                else:
                    responses = {b"CAPA": b"+OK\r\nSTLS\r\nUIDL\r\n.", b"USER": b"+OK", b"PASS": b"+OK",
                                 b"UIDL": b"+OK\r\n1 stable\r\n.", b"LIST": b"+OK 1 7",
                                 b"RETR": b"+OK\r\nhello\r\n."}
                    writer.write(responses.get(verb, b"-ERR unexpected") + b"\r\n")
                await writer.drain()
        finally:
            writer.close()
            self.writers.discard(writer)

    async def test_real_clients_with_verified_tls(self):
        for protocol in ("imap", "pop3"):
            for tls in ("implicit", "starttls"):
                with self.subTest(protocol=protocol, tls=tls):
                    self.protocol, self.verbs, self.writers, self.cleartext = protocol, [], set(), False
                    server = await asyncio.start_server(self.serve, "127.0.0.1", 0,
                                                        ssl=self.context if tls == "implicit" else None)
                    async with server:
                        account = mail_protocols.Account(protocol=protocol, host="127.0.0.1", username="local",
                                                         tls=tls, port=server.sockets[0].getsockname()[1])

                        def read():
                            with mail_protocols.connect(account, "dummy") as client:
                                _, uid = client.identifiers()[0]
                                return client.read(uid)

                        with patch.dict(os.environ, SSL_CERT_FILE=str(self.cert)):
                            self.assertEqual((await asyncio.to_thread(read)).strip(), b"hello")
                        self.assertFalse(self.cleartext)
                        self.assertFalse({b"SELECT", b"STORE", b"EXPUNGE", b"DELE"} & set(self.verbs))
                        for writer in self.writers:
                            writer.close()
