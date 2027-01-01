"""Ephemeral attachments. Extract once, return to the tab, never write to the folder index."""
import base64
import io
import struct
from uuid import uuid4
from typing import Literal

import pypdfium2 as pdfium
from fastapi import APIRouter, Depends, HTTPException, UploadFile
from pydantic import BaseModel, Field, model_validator

from . import pdf_text, readers
from pathlib import Path

router = APIRouter()
# Validation ceilings for client-controlled settings, independent of model capacity.
MAX_PAGES = 128
MAX_CHARS = 500_000
MAX_IMAGE_MB = 128


class UploadLimits(BaseModel):
    pdfMode: Literal["auto", "text", "vision"] = "auto"
    fileMiB: int = Field(20, ge=1, le=128)
    pages: int = Field(16, ge=1, le=MAX_PAGES)
    chars: int = Field(24000, ge=1, le=MAX_CHARS)
    imageMB: int = Field(20, ge=1, le=MAX_IMAGE_MB)
    pixels: int = Field(1800, ge=256, le=4096)


class Attachment(BaseModel):
    id: str = Field(pattern=r"^upload-[a-f0-9]{32}$")
    name: str = Field(min_length=1, max_length=512)
    pages: list[str] = Field(min_length=1, max_length=MAX_PAGES)
    headings: list[str] = Field(default_factory=list, max_length=MAX_PAGES)
    imagePages: list[int] = Field(default_factory=list, max_length=MAX_PAGES)
    images: list[str] = Field(default_factory=list, max_length=MAX_PAGES)

    @model_validator(mode="after")
    def validate_content(self):
        if sum(map(len, self.pages)) > MAX_CHARS or sum(map(len, self.images)) > MAX_IMAGE_MB * 1_000_000:
            raise ValueError("Anhang zu groß.")
        if self.headings and len(self.headings) != len(self.pages):
            raise ValueError("Unvollständige Abschnittstitel.")
        if self.imagePages:
            if (len(self.images) != len(self.imagePages) or self.imagePages != sorted(set(self.imagePages))
                    or self.imagePages[0] < 1 or self.imagePages[-1] > len(self.pages)):
                raise ValueError("Ungültige Bildzuordnung.")
        elif self.images and len(self.images) != len(self.pages):
            raise ValueError("Unvollständige Seitenbilder.")
        if not self.images and not any(text.strip() for text in self.pages):
            raise ValueError("Kein Inhalt.")
        return self

    def image_tokens(self):
        # Approximate vision cost using 32px tiles. Read only the PNG header.
        total = 0
        for image in self.images:
            header = base64.b64decode(image[:32], validate=True)
            if len(header) != 24 or not header.startswith(b"\x89PNG\r\n\x1a\n"):
                raise ValueError("Invalid image header")
            width, height = struct.unpack(">II", header[16:24])
            total += ((width + 31) // 32) * ((height + 31) // 32)
        return total

    def sources(self):
        return [
            dict(marker=i, docId=self.id, page=i, name=self.name, locator=(self.headings[i-1] if self.headings else "") or f"S. {i}",
                 text=text or "(Seitenbild)", snippet=text[:320] or "Seitenbild", score=1.0)
            for i, text in enumerate(self.pages, 1)
        ]


def _visual_page(page):
    # A heuristic for direct uploads only. Plain text pages need no rasterization.
    if pdf_text.pdfium_c.FPDFPage_GetAnnotCount(page):
        return True
    if not page.get_textpage().get_text_bounded().strip():
        return True
    for obj in page.get_objects():
        if obj.type in (pdf_text.pdfium_c.FPDF_PAGEOBJ_IMAGE, pdf_text.pdfium_c.FPDF_PAGEOBJ_PATH):
            x0, y0, x1, y1 = obj.get_bounds()
            if x1 - x0 >= 6 and y1 - y0 >= 6:
                return True
    return False


def _pdf(data: bytes, limits: UploadLimits):
    pages, images, image_pages = [], [], []
    total = 0
    with pdf_text._pdfium_lock:
        pdf = pdfium.PdfDocument(data)
        try:
            if len(pdf) > limits.pages:
                raise HTTPException(413, f"Maximal {limits.pages} Seiten pro Anhang. Bitte PDF teilen oder Ordner indexieren.")
            pdf.init_forms()
            for index in range(len(pdf)):
                page = pdf[index]
                try:
                    render = limits.pdfMode == "vision" or (limits.pdfMode == "auto" and _visual_page(page))
                    try:
                        record = pdf_text._read_page(page, index + 1, allow_ocr=render)
                        text = "\n\n".join(record["paragraphs"])
                    except RuntimeError:
                        # Optional OS OCR can be unavailable even when Vision imports.
                        # Retain embedded text and the page image for multimodal models.
                        text = page.get_textpage().get_text_bounded()
                    pages.append(text.strip())
                    if not render and (text.strip() or limits.pdfMode == "text"):
                        continue
                    scale = min(150 / 72, limits.pixels / max(*page.get_size(), 1))
                    buffer = io.BytesIO()
                    page.render(scale=scale, may_draw_forms=True).to_pil().save(buffer, "PNG")
                    image = base64.b64encode(buffer.getvalue()).decode("ascii")
                    total += len(image)
                    if total > limits.imageMB * 1_000_000:
                        raise HTTPException(413, f"Seitenbilder größer als {limits.imageMB} MB. Bitte PDF teilen oder Ordner indexieren.")
                    images.append(image)
                    image_pages.append(index + 1)
                finally:
                    page.close()
        finally:
            pdf.close()
    return pages, images, image_pages


@router.post("/api/documents")
def upload(file: UploadFile, limits: UploadLimits = Depends()):
    name = file.filename or ""
    max_bytes = limits.fileMiB * 1024 * 1024
    data = file.file.read(max_bytes + 1)
    if not data or not name or len(name) > 512:
        raise HTTPException(422, "Leere Datei oder ungültiger Dateiname.")
    if len(data) > max_bytes:
        raise HTTPException(413, f"Maximal {limits.fileMiB} MiB pro Anhang.")
    suffix = Path(name).suffix.lower()
    headings, image_pages = [], []
    if suffix == ".pdf":
        try:
            pages, images, image_pages = _pdf(data, limits)
        except (pdfium.PdfiumError, RuntimeError, ValueError, OSError) as exc:
            raise HTTPException(422, "PDF beschädigt oder passwortgeschützt.") from exc
    elif suffix in readers.KINDS:
        try:
            records = readers.read(suffix, data)
        except Exception as exc:
            raise HTTPException(422, "Datei konnte nicht gelesen werden. Format und Passwortschutz prüfen.") from exc
        if len(records) > MAX_PAGES:
            raise HTTPException(413, f"Maximal {MAX_PAGES} Abschnitte. Bitte Ordner indexieren.")
        separator = "\n" if suffix in (".csv", ".xlsx", ".ods") else "\n\n"
        pages = [separator.join(record["paragraphs"]) for record in records]
        headings = [record.get("heading", "") for record in records]
        images = []
    else:
        raise HTTPException(415, "Unterstützte Formate: PDF, " + ", ".join(readers.KINDS.values()))
    if suffix == ".pdf" and limits.pdfMode == "text" and not all(pages):
        raise HTTPException(422, "Seite ohne Text. Bitte Automatisch oder Vision wählen und PDF erneut hochladen.")
    if not pages or not (any(pages) or images):
        raise HTTPException(422, "Die Datei enthält keinen lesbaren Inhalt.")
    if sum(map(len, pages)) > limits.chars:
        raise HTTPException(413, f"Maximal {limits.chars} Zeichen pro Anhang. Bitte Datei teilen oder Ordner indexieren.")
    return Attachment(id="upload-" + uuid4().hex, name=name, pages=pages, images=images, headings=headings, imagePages=image_pages)
