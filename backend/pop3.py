"""Loopback-only POP3 compatibility endpoint. No access to mail or document storage."""
import asyncio
import base64

GREETING = b"+OK Local empty mailbox"
CAPABILITIES = b"+OK Capabilities\r\nUSER\r\nSASL PLAIN\r\nUIDL\r\nTOP\r\n."
USERS = (b"local", b"local@localhost")
PASSWORD = b"local"  # Public dummy credentials, never a personal mailbox password.


class EmptyMailbox:
    def __init__(self, host, port):
        self.address = host, port
        self.server = None
        self.sessions = set()

    async def start(self):
        self.server = await asyncio.start_server(self.handle, *self.address, limit=1024)

    async def close(self):
        self.server.close()
        for writer in list(self.sessions):
            writer.close()
        await self.server.wait_closed()

    async def handle(self, reader, writer):
        self.sessions.add(writer)
        try:
            authenticated = False
            username = b""
            response = GREETING
            while True:
                writer.write(response + b"\r\n")
                await writer.drain()
                line = await asyncio.wait_for(reader.readline(), timeout=120)
                if not line:
                    break
                command, _, arg = line.rstrip(b"\r\n").partition(b" ")
                command = command.upper()
                if command == b"QUIT":
                    writer.write(b"+OK Goodbye\r\n")
                    await writer.drain()
                    break
                if command == b"CAPA":
                    response = CAPABILITIES
                elif not authenticated:
                    if command == b"USER":
                        username = arg.lower()
                        response = b"+OK Password required"
                        continue
                    if command == b"AUTH" and not arg:
                        response = b"+OK Methods\r\nPLAIN\r\n."
                        continue
                    if command == b"PASS":
                        authenticated = username in USERS and arg == PASSWORD
                    elif command == b"AUTH" and arg.split(b" ")[0].upper() == b"PLAIN":
                        encoded = arg.partition(b" ")[2]
                        if not encoded:
                            writer.write(b"+ \r\n")
                            await writer.drain()
                            encoded = (await asyncio.wait_for(reader.readline(), timeout=30)).strip()
                        try:
                            _, user, password = base64.b64decode(encoded, validate=True).split(b"\0")
                            authenticated = user.lower() in USERS and password == PASSWORD
                        except ValueError:
                            authenticated = False
                    username = b""
                    response = b"+OK Empty mailbox" if authenticated else b"-ERR Authentication required"
                elif command == b"STAT":
                    response = b"+OK 0 0"
                elif command in (b"LIST", b"UIDL") and not arg:
                    response = b"+OK 0 messages\r\n."
                elif command in (b"LIST", b"UIDL", b"RETR", b"TOP", b"DELE"):
                    response = b"-ERR No such message"
                elif command in (b"NOOP", b"RSET"):
                    response = b"+OK"
                else:
                    response = b"-ERR Unsupported command"
        except (TimeoutError, ConnectionError, ValueError):
            pass
        finally:
            self.sessions.discard(writer)
            writer.close()
