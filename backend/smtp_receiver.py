"""Receive-only SMTP transport, bound to the FastAPI event loop."""
import asyncio

from aiosmtpd.smtp import SMTP

from . import mail_routes


class Session(SMTP):
    def connection_made(self, transport):
        self.event_handler.sessions.add(transport)
        super().connection_made(transport)

    def connection_lost(self, error):
        self.event_handler.sessions.discard(self.transport)
        super().connection_lost(error)


class Receiver:
    def __init__(self, settings, accept):
        self.settings = settings
        self.accept = accept
        self.server = None
        self.sessions = set()

    async def start(self):
        loop = asyncio.get_running_loop()
        self.server = await loop.create_server(self.protocol, self.settings.host, self.settings.port)

    def protocol(self):
        return Session(self, hostname="localhost", data_size_limit=25 * 1024 * 1024,
                    enable_SMTPUTF8=True, timeout=120, command_call_limit=500)

    async def close(self):
        if self.server:
            self.server.close()
            for transport in list(self.sessions):
                transport.close()
            await self.server.wait_closed()
            self.server = None

    async def handle_RCPT(self, server, session, envelope, address, rcpt_options):
        if not self.settings.lookup(address):
            return "550 5.1.1 Unknown local recipient"
        if envelope.rcpt_tos:
            return "452 4.5.3 One local recipient per delivery"
        envelope.rcpt_tos.append(address)
        return "250 2.1.5 OK"

    async def handle_DATA(self, server, session, envelope):
        recipient = envelope.rcpt_tos[0]
        workflow = self.settings.lookup(recipient)
        if not self.server or not workflow:
            return "550 5.1.1 Route disabled"
        try:
            intake = await asyncio.to_thread(mail_routes.parse, envelope.original_content,
                                             envelope.mail_from, recipient)
            await self.accept(intake, workflow)
        except (ValueError, LookupError, RecursionError, TypeError):
            return "554 5.6.0 Invalid message or no matching content"
        except Exception:
            return "451 4.3.0 Local delivery failed"
        return "250 2.0.0 Stored locally"
