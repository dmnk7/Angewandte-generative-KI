"""Read-only, TLS-protected transports. No ingestion or credential storage here."""
import base64
import hashlib
import imaplib
import json
import poplib
import re
import ssl
from contextlib import contextmanager
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from .workflows import Workflow

LIMIT = 25 * 1024 * 1024
TIMEOUT = 15


class Account(BaseModel):
    model_config = ConfigDict(extra="forbid")
    protocol: Literal["imap", "pop3"] = "imap"
    host: str = Field("", max_length=253)
    port: int = Field(993, ge=1, le=65535)
    tls: Literal["implicit", "starttls"] = "implicit"
    auth: Literal["password", "xoauth2"] = "password"
    username: str = Field("", max_length=320)
    folder: str = Field("INBOX", min_length=1, max_length=512)
    interval: int = Field(300, ge=30, le=86400)
    workflow: Workflow = Field(default_factory=Workflow)

    @field_validator("host", "username", "folder")
    @classmethod
    def clean(cls, value, info):
        if not value.isprintable() and value:
            raise ValueError("Keine Steuerzeichen erlaubt.")
        if info.field_name == "host" and value and not re.fullmatch(r"[\w.:-]+", value):
            raise ValueError("Ungültiger Servername.")
        return value.strip()

    def identity(self):
        parts = [self.protocol, self.host.lower(), self.port, self.username, self.auth, self.tls]
        return hashlib.sha256(json.dumps(parts).encode()).hexdigest()

    def message_key(self, uid, validity=""):
        parts = [self.protocol, self.host.lower(), self.port, self.username,
                 self.folder if self.protocol == "imap" else "", validity, uid]
        return hashlib.sha256(json.dumps(parts).encode()).hexdigest()


def mailbox_name(name):
    """IMAP modified UTF-7 quoted mailbox."""
    def encode(match):
        if match[0] == "&":
            return "&-"
        payload = base64.b64encode(match[0].encode("utf-16-be")).decode().rstrip("=").replace("/", ",")
        return "&" + payload + "-"
    value = re.sub(r"&|[^ -~]+", encode, name)
    return '"' + value.replace('\\', '\\\\').replace('"', '\\"') + '"'


def checked(result):
    status, data = result
    if status != "OK":
        raise ValueError("Mailbox command failed")
    return data


class Imap:
    def __init__(self, client, account, secret):
        self.client, self.account = client, account
        if account.auth == "xoauth2":
            client.authenticate("XOAUTH2", lambda challenge: b"" if challenge else oauth(account, secret))
        else:
            client.login(client._quote(account.username), secret)
        checked(client.select(mailbox_name(account.folder), readonly=True))
        validity = client.response("UIDVALIDITY")[1][0]
        if not validity or not validity.isdigit():
            raise ValueError("Missing UIDVALIDITY")
        self.validity = validity.decode()

    def identifiers(self):
        data = checked(self.client.uid("SEARCH", None, "ALL"))
        return [(self.account.message_key(uid.decode(), self.validity), uid)
                for uid in (data[0] or b"").split() if uid.isdigit()]

    def read(self, uid):
        data = checked(self.client.uid("FETCH", uid, f"(BODY.PEEK[]<0.{LIMIT + 1}>)"))
        body = next(item[1] for item in data if isinstance(item, tuple))
        return body if len(body) <= LIMIT else None


class Pop:
    def __init__(self, client, account, secret):
        self.client, self.account = client, account
        if account.auth == "xoauth2":
            client._shortcmd("AUTH XOAUTH2 " + base64.b64encode(oauth(account, secret)).decode())
        else:
            client.user(account.username)
            client.pass_(secret)
        self.uids = client.uidl()[1]  # Refuse mailboxes without stable identifiers.

    def identifiers(self):
        result = []
        for line in self.uids:
            number, uid = line.split()
            result.append((self.account.message_key(uid.decode("ascii")), int(number)))
        return result

    def read(self, number):
        if int(self.client.list(number).split()[-1]) > LIMIT:
            return None
        lines = self.client.retr(number)[1]
        return b"\r\n".join(lines) + b"\r\n"


def oauth(account, secret):
    return f"user={account.username}\x01auth=Bearer {secret}\x01\x01".encode()


@contextmanager
def connect(account, secret):
    context = ssl.create_default_context()
    implicit = account.tls == "implicit"
    args = (account.host, account.port)
    if account.protocol == "imap":
        client = (imaplib.IMAP4_SSL(*args, ssl_context=context, timeout=TIMEOUT) if implicit
                  else imaplib.IMAP4(*args, timeout=TIMEOUT))
        try:
            client.debug = 0
            if not implicit:
                client.starttls(ssl_context=context)
            yield Imap(client, account, secret)
        finally:
            client.shutdown()
    else:
        client = (poplib.POP3_SSL(*args, context=context, timeout=TIMEOUT) if implicit
                  else poplib.POP3(*args, timeout=TIMEOUT))
        try:
            if not implicit:
                client.stls(context=context)
            yield Pop(client, account, secret)
        finally:
            # Close without entering the POP3 UPDATE state.
            client.close()


def test_connection(account, secret):
    with connect(account, secret):
        pass
