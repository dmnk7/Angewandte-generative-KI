"""Local Office readers. Never unpack archives to disk or launch an office application."""
from io import BytesIO
from zipfile import ZipFile

from defusedxml.ElementTree import fromstring
from docx import Document
from docx.table import Table

MEDIA_TYPES = {
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".odt": "application/vnd.oasis.opendocument.text",
    ".ods": "application/vnd.oasis.opendocument.spreadsheet",
}

TEXT = "{urn:oasis:names:tc:opendocument:xmlns:text:1.0}"
OFFICE = "{urn:oasis:names:tc:opendocument:xmlns:office:1.0}"
TABLE = "{urn:oasis:names:tc:opendocument:xmlns:table:1.0}"
STYLE = "{urn:oasis:names:tc:opendocument:xmlns:style:1.0}"


def checked_package(data):
    stream = BytesIO(data)
    with ZipFile(stream) as archive:
        parts = archive.infolist()
        if len(parts) > 5000 or sum(p.file_size for p in parts) > 128 * 1024**2:
            raise ValueError("Office archive too large")
        if any(p.flag_bits & 1 for p in parts):
            raise ValueError("Encrypted Office archive")
    stream.seek(0)
    return stream


def odf_body(package, kind):
    with ZipFile(package) as archive:
        root = fromstring(archive.read("content.xml"), forbid_dtd=True)
    body = root.find(f"{OFFICE}body/{OFFICE}{kind}")
    if body is None:
        raise ValueError("Wrong OpenDocument type")
    return body


def odf_text(element):
    pieces = [element.text or ""]
    for child in element:
        if child.tag in (TEXT + "s", TEXT + "tab"):
            pieces.append(" ")
        elif child.tag == TEXT + "line-break":
            pieces.append("\n")
        elif child.tag != OFFICE + "annotation":
            pieces.append(odf_text(child))
        pieces.append(child.tail or "")
    return "".join(pieces)


def _odt_blocks(node):
    for child in node:
        if child.tag in (TEXT + "p", TEXT + "h"):
            yield child.tag == TEXT + "h", odf_text(child)
        elif child.tag == TABLE + "table":
            for row in child.iter(TABLE + "table-row"):
                cells = [" ".join(odf_text(p) for p in cell.iter(TEXT + "p")) for cell in row]
                yield False, " | ".join(cells)
        elif child.tag != OFFICE + "annotation":
            yield from _odt_blocks(child)


def _word_blocks(container):
    for item in container.iter_inner_content():
        if isinstance(item, Table):
            for row in item.rows:
                yield False, " | ".join(cell.text for cell in row.cells)
        else:
            style = item.style.name if item.style else ""
            yield style.startswith(("Heading", "Title", "Überschrift")), item.text


def writer_blocks(suffix, data):
    package = checked_package(data)
    if suffix == ".docx":
        document = Document(package)
        for part in ("header", "body", "footer"):
            if part == "body":
                yield from _word_blocks(document)
                continue
            for section in document.sections:
                for prefix in ("", "first_page_", "even_page_"):
                    region = getattr(section, prefix + part)
                    if not region.is_linked_to_previous:
                        yield from _word_blocks(region)
    else:
        body = odf_body(package, "text")
        with ZipFile(package) as archive:
            styles = fromstring(archive.read("styles.xml"), forbid_dtd=True) if "styles.xml" in archive.namelist() else None
        if styles is not None:
            for header in styles.iter(STYLE + "header"):
                yield from _odt_blocks(header)
        yield from _odt_blocks(body)
        if styles is not None:
            for footer in styles.iter(STYLE + "footer"):
                yield from _odt_blocks(footer)
