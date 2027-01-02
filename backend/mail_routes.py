"""Envelope routing and MIME conversion. Header recipients never choose a workflow."""
from email import policy
from email.parser import BytesParser
from ipaddress import ip_address

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from . import office, readers
from .workflows import Intake, Workflow


class Route(BaseModel):
    model_config = ConfigDict(extra="forbid")
    address: str = Field(max_length=254, pattern=r"^[a-zA-Z0-9_+.%\-]+@[a-zA-Z0-9][a-zA-Z0-9.\-]*$")
    workflow: Workflow


class Settings(BaseModel):
    model_config = ConfigDict(extra="forbid")
    enabled: bool = False
    host: str = "127.0.0.1"
    port: int = Field(1025, ge=1, le=65535)
    popEnabled: bool = False
    popHost: str = "127.0.0.1"
    popPort: int = Field(1110, ge=1, le=65535)
    routes: list[Route] = Field(default_factory=list, max_length=100)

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
        if self.enabled and self.popEnabled and (self.host, self.port) == (self.popHost, self.popPort):
            raise ValueError("SMTP und POP3 benötigen unterschiedliche Ports.")
        if self.enabled and not self.routes:
            raise ValueError("Zum Aktivieren mindestens eine Route anlegen.")
        if len({r.address.lower() for r in self.routes}) != len(self.routes):
            raise ValueError("Eine Adresse darf nur einmal vorkommen.")
        return self

    def lookup(self, recipient):
        return next((r.workflow for r in self.routes if r.address.lower() == recipient.lower()), None)


_SUFFIX = {mime: ext for ext, mime in office.MEDIA_TYPES.items()}
_SUFFIX.update({"application/pdf": ".pdf", "text/plain": ".txt", "text/csv": ".csv"})


def parse(raw: bytes, sender: str, recipient: str) -> Intake:
    message = BytesParser(policy=policy.default).parsebytes(raw)
    metadata = {k: str(message[k])[:1024] for k in ("Subject", "From", "To", "Date", "Message-ID") if message[k]}
    metadata.update(sender=sender, recipient=recipient)
    bodies, files = [], []
    for i, part in enumerate(message.walk()):
        if i >= 250:
            raise ValueError("Zu viele MIME-Teile.")
        if i == 0 or part.get_content_type() == "message/rfc822":
            for mail in [message] if i == 0 else part.get_payload():
                bodies.append(readers.mail_text(mail))
        if part.is_multipart() or not (part.get_filename() or part.is_attachment()):
            continue
        data = part.get_payload(decode=True)
        if data is not None:
            name = part.get_filename() or f"Anhang-{i}" + _SUFFIX.get(part.get_content_type(), ".bin")
            files.append((name, data))
    return Intake(files, metadata, "\n\n".join(bodies), raw)
