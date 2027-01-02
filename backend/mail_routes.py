"""Envelope routing and MIME conversion. Header recipients never choose a workflow."""
import re
from typing import Literal
from email import policy
from email.parser import BytesParser
from ipaddress import ip_address

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from . import office, readers
from .workflows import Intake, Workflow
from .mail_protocols import Account


class Route(BaseModel):
    model_config = ConfigDict(extra="forbid")
    address: str = Field(max_length=254, pattern=r"^[a-zA-Z0-9_+.%\-]+@[a-zA-Z0-9][a-zA-Z0-9.\-]*$")
    workflow: Workflow


class Settings(BaseModel):
    model_config = ConfigDict(extra="forbid")
    handlingEnabled: bool = False
    mode: Literal["local", "external"] = "local"
    account: Account = Field(default_factory=Account)
    enabled: bool = False
    host: str = "127.0.0.1"
    port: int = Field(1025, ge=1, le=65535)
    popEnabled: bool = False
    popHost: str = "127.0.0.1"
    popPort: int = Field(1110, ge=1, le=65535)
    routes: list[Route] = Field(default_factory=list, max_length=100)

    @model_validator(mode="before")
    @classmethod
    def migrate_local(cls, data):
        if isinstance(data, dict) and "handlingEnabled" not in data:
            return {**data, "handlingEnabled": bool(data.get("enabled") or data.get("popEnabled"))}
        return data

    @property
    def external(self):
        return self.handlingEnabled and self.mode == "external"

    @property
    def local(self):
        return self.handlingEnabled and self.mode == "local"

    @field_validator("host", "popHost")
    @classmethod
    def loopback(cls, host):
        if host == "localhost":
            return "127.0.0.1"
        address = ip_address(host)
        if not address.is_loopback:
            raise ValueError("Nur lokale Loopback-Adressen sind erlaubt.")
        return str(address)

    @model_validator(mode="after")
    def unique_routes(self):
        if self.external and not (self.account.host and self.account.username):
            raise ValueError("Server und Benutzername fehlen.")
        if self.local and self.enabled and self.popEnabled and (self.host, self.port) == (self.popHost, self.popPort):
            raise ValueError("SMTP und POP3 benötigen unterschiedliche Ports.")
        if self.local and self.enabled and not self.routes:
            raise ValueError("Zum Aktivieren mindestens eine Route anlegen.")
        if len({r.address.lower() for r in self.routes}) != len(self.routes):
            raise ValueError("Eine Adresse darf nur einmal vorkommen.")
        return self

    def lookup(self, recipient):
        return next((r.workflow for r in self.routes if r.address.lower() == recipient.lower()), None)


_SUFFIX = {mime: ext for ext, mime in office.MEDIA_TYPES.items()}
_SUFFIX.update({"application/pdf": ".pdf", "text/plain": ".txt", "text/csv": ".csv"})


_FORWARD = re.compile(
    r"(?im)^[> \t-]*(?:begin forwarded message|forwarded message|original message|"
    r"anfang der weitergeleiteten nachricht|weitergeleitete nachricht|ursprüngliche nachricht)[: \t-]*\r?$"
)


def forwarded_headers(text):
    """Treat inline forwarding headers as hints, never as authenticated identities."""
    for block in reversed(_FORWARD.split(text)[1:]):
        fields = {}
        for line in block.strip().splitlines()[:12]:
            line = line.lstrip("> ").strip()
            if not line and fields:
                break
            key, _, value = line.partition(":")
            if key.lower() in ("von", "from"):
                fields["originalSender"] = value.strip()[:1024]
            elif key.lower() in ("date", "datum", "gesendet", "sent"):
                fields["originalDate"] = value.strip()[:1024]
            elif key.lower() in ("subject", "betreff"):
                fields["originalSubject"] = value.strip()[:1024]
        if fields.get("originalSender"):
            return fields
    return {}


def parse(raw: bytes, sender: str, recipient: str) -> Intake:
    message = BytesParser(policy=policy.default).parsebytes(raw)
    metadata = {k: str(message[k])[:1024] for k in ("Subject", "From", "To", "Cc", "Date", "Message-ID") if message[k]}
    metadata.update(sender=sender, recipient=recipient)
    bodies, files, forwarded = [], [], []
    for i, part in enumerate(message.walk()):
        if i >= 250:
            raise ValueError("Zu viele MIME-Teile.")
        if i == 0 or part.get_content_type() == "message/rfc822":
            for mail in [message] if i == 0 else part.get_payload():
                bodies.append(readers.mail_text(mail))
                if i and mail.get("From"):
                    forwarded.append(mail)
        if part.is_multipart() or not (part.get_filename() or part.is_attachment()):
            continue
        data = part.get_payload(decode=True)
        if data is not None:
            name = part.get_filename() or f"Anhang-{i}" + _SUFFIX.get(part.get_content_type(), ".bin")
            files.append((name, data))
    body = "\n\n".join(bodies)
    if len(forwarded) == 1:
        for key in ("From", "Date", "Subject"):
            if forwarded[0].get(key):
                field = "Sender" if key == "From" else key
                metadata["original" + field] = str(forwarded[0][key])[:1024]
    elif not forwarded:
        metadata.update(forwarded_headers(body))
    return Intake(files, metadata, body, raw, is_email=True)
