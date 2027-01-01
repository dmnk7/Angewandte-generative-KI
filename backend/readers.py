"""Non-PDF readers shared by the folder index and temporary attachments."""
import re
from email import policy
from email.parser import BytesParser
from html.parser import HTMLParser

from . import office, sheets

KINDS = {ext: ext[1:].upper() for ext in (*office.MEDIA_TYPES, ".txt", ".md", ".csv", ".eml")}


class _MailText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []
        self.hidden = False

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "head"):
            self.hidden = True
        elif tag in ("p", "br", "div", "tr"):
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if tag in ("script", "style", "head"):
            self.hidden = False

    def handle_data(self, data):
        if not self.hidden:
            self.parts.append(data)


def _mail(data):
    message = BytesParser(policy=policy.default).parsebytes(data)
    return mail_text(message)


def mail_text(message):
    headers = [f"{key}: {message[key]}" for key in ("From", "To", "Cc", "Date", "Subject") if message[key]]
    body = message.get_body(preferencelist=("plain", "html"))
    text = body.get_content() if body else ""
    if body and body.get_content_subtype() == "html":
        parser = _MailText()
        parser.feed(text)
        parser.close()
        text = "".join(parser.parts)
    return "\n".join(headers) + "\n\n" + text


def sections(blocks):
    """Keep content in reading order and assign stable logical section numbers."""
    pages = []
    heading = ""
    paragraphs = []

    def flush():
        if paragraphs:
            number = len(pages) + 1
            pages.append({"number": number, "heading": heading or f"Abschnitt {number}",
                          "paragraphs": paragraphs.copy()})
            paragraphs.clear()

    for title, text in blocks:
        if title:
            flush()
            heading = text.strip()[:160]
        if text.strip():
            paragraphs.append(text.strip())
    flush()
    return pages


def read(suffix: str, data: bytes) -> list[dict]:
    if suffix not in KINDS:
        raise ValueError("Unbekanntes Format")
    if suffix in (".xlsx", ".ods", ".csv"):
        return sheets.read(suffix, data)
    if suffix in (".docx", ".odt"):
        return sections(office.writer_blocks(suffix, data))
    text = _mail(data) if suffix == ".eml" else data.decode("utf-8-sig", errors="replace")
    text = text.replace("\r\n", "\n").replace("\r", "\n").strip()
    if suffix == ".md":
        return sections((bool(re.match(r"^#{1,6}\s", line)), line) for line in text.splitlines())
    return [{"number": 1, "paragraphs": [part.strip() for part in text.split("\n\n") if part.strip()]}]
