"""PDF-Seiten als Text lesen, so wie sie aussehen.

Der eingebettete Text ist maßgeblich. Texterkennung (OCR) ergänzt nur Stellen, die auf der
Seite sichtbar sind, aber keinen Text hinterlegt haben: Scans, Bilder, als Form gezeichnete
Zeichen und ausgefüllte Formularfelder. Sie läuft lokal über das Vision-Framework von macOS.
Auf anderen Systemen entfällt sie, der eingebettete Text wird trotzdem gelesen.
"""
from __future__ import annotations

import io
import math
import re
import statistics
import threading
from dataclasses import dataclass, replace
from pathlib import Path

import pypdfium2 as pdfium
import pypdfium2.raw as pdfium_c

try:
    import objc
    import Vision
    from Foundation import NSData
except ImportError:
    Vision = None

OCR_SCALE = 3.5
OCR_MAX_PIXELS = 4000
OCR_MIN_CONFIDENCE = 0.3
LAYOUT_COLUMNS = 100
# Ab dieser Länge gilt eine Zeile als Fließtext und nicht als Tabellenzelle.
COLUMN_LINE = 25

# PDFium darf nicht aus mehreren Threads gleichzeitig benutzt werden.
_pdfium_lock = threading.Lock()


@dataclass
class Word:
    text: str
    left: float
    bottom: float
    right: float
    top: float

    @property
    def middle(self):
        return (self.bottom + self.top) / 2

    @property
    def height(self):
        return max(1.0, self.top - self.bottom)


def read_pages(path: Path) -> list[dict]:
    """Liefert je Seite Nummer, Absätze und ob Texterkennung beigetragen hat."""
    with _pdfium_lock:
        pdf = pdfium.PdfDocument(str(path))
        try:
            pdf.init_forms()
            return [_read_page(pdf[index], index + 1) for index in range(len(pdf))]
        finally:
            pdf.close()


def _read_page(page, number: int, *, allow_ocr=True) -> dict:
    textpage = page.get_textpage()
    words, centers, sideways = _embedded_words(textpage)
    found = _missing_words(page, centers) if allow_ocr and Vision and _needs_ocr(page, words) else []

    # Gedrehte Seiten haben andere Koordinaten als ihr Bild, dort zählt die Lesereihenfolge.
    if page.get_rotation() and words:
        paragraphs = _plain_paragraphs(textpage)
        found = []
    else:
        paragraphs = [text for block, columns in _blocks(words + found) for text in _layout(block, columns)]
        if sideways:
            paragraphs.append(sideways)
    return {"number": number, "paragraphs": paragraphs, "ocr": bool(found)}


def _embedded_words(textpage):
    words: list[Word] = []
    centers: list[tuple[float, float]] = []
    sideways = ""
    current: Word | None = None
    for index in range(textpage.count_chars()):
        code = pdfium_c.FPDFText_GetUnicode(textpage, index)
        char = chr(code)
        if code in (0, 0xFFFE, 0xFFFF) or char.isspace():
            current = None
            if sideways and not sideways.endswith(" "):
                sideways += " "
            continue
        left, bottom, right, top = textpage.get_charbox(index, loose=True)
        centers.append(((left + right) / 2, (bottom + top) / 2))
        # Senkrechte Randbeschriftung würde sich sonst Zeichen für Zeichen in die Zeilen mischen.
        if abs(math.sin(pdfium_c.FPDFText_GetCharAngle(textpage, index))) > 0.5:
            sideways += char
            current = None
            continue
        gap = left - current.right if current else 0
        same_line = current and abs((bottom + top) / 2 - current.middle) < current.height / 2
        if current and same_line and -current.height < gap < current.height * 0.12:
            current.text += char
            current.left, current.right = min(current.left, left), max(current.right, right)
            current.bottom, current.top = min(current.bottom, bottom), max(current.top, top)
        else:
            current = Word(char, left, bottom, right, top)
            words.append(current)
    return words, centers, sideways.strip()


def _needs_ocr(page, words) -> bool:
    if not words:
        return True
    for item in page.get_objects():
        if item.type not in (pdfium_c.FPDF_PAGEOBJ_IMAGE, pdfium_c.FPDF_PAGEOBJ_PATH):
            continue
        left, bottom, right, top = item.get_bounds()
        width, height = right - left, top - bottom
        if item.type == pdfium_c.FPDF_PAGEOBJ_IMAGE:
            if width > 15 and height > 6:
                return True
        # Linien und Kästen haben höchstens fünf Segmente, gezeichnete Zeichen mehr.
        elif 1 < width < 200 and 3 < height < 60 and pdfium_c.FPDFPath_CountSegments(item) > 5:
            return True
    for index in range(pdfium_c.FPDFPage_GetAnnotCount(page)):
        annotation = pdfium_c.FPDFPage_GetAnnot(page, index)
        subtype = pdfium_c.FPDFAnnot_GetSubtype(annotation)
        pdfium_c.FPDFPage_CloseAnnot(annotation)
        if subtype in (pdfium_c.FPDF_ANNOT_WIDGET, pdfium_c.FPDF_ANNOT_FREETEXT):
            return True
    return False


def _missing_words(page, centers) -> list[Word]:
    width, height = page.get_size()
    origin_x, origin_y = page.get_bbox()[:2]
    scale = min(OCR_SCALE, OCR_MAX_PIXELS / max(width, height))
    buffer = io.BytesIO()
    page.render(scale=scale).to_pil().save(buffer, "PNG")

    found = []
    for text, x, y, box_width, box_height in _recognize(buffer.getvalue()):
        word = Word(text, origin_x + x * width, origin_y + y * height,
                    origin_x + (x + box_width) * width, origin_y + (y + box_height) * height)
        slack = word.height * 0.2
        covered = any(word.left <= cx <= word.right and word.bottom - slack <= cy <= word.top + slack
                      for cx, cy in centers)
        if not covered and any(char.isalnum() for char in text):
            found.append(word)
    return found


def _recognize(png: bytes):
    """Erkannte Wörter mit relativer Position, Ursprung unten links."""
    words = []
    with objc.autorelease_pool():
        request = Vision.VNRecognizeTextRequest.alloc().init()
        request.setRecognitionLevel_(Vision.VNRequestTextRecognitionLevelAccurate)
        request.setRecognitionLanguages_(["de-DE", "en-US"])
        # Die Sprachkorrektur würde Beträge, Nummern und Namen „verbessern“.
        request.setUsesLanguageCorrection_(False)
        data = NSData.dataWithBytes_length_(png, len(png))
        handler = Vision.VNImageRequestHandler.alloc().initWithData_options_(data, None)
        done, error = handler.performRequests_error_([request], None)
        if not done:
            raise RuntimeError(f"Texterkennung fehlgeschlagen: {error}")
        for observation in request.results() or []:
            candidate = observation.topCandidates_(1)[0]
            if candidate.confidence() < OCR_MIN_CONFIDENCE:
                continue
            line = str(candidate.string())
            start = 0
            for part in line.split():
                start = line.index(part, start)
                # NSString zählt UTF-16-Einheiten.
                offset = len(line[:start].encode("utf-16-le")) // 2
                length = len(part.encode("utf-16-le")) // 2
                box, _ = candidate.boundingBoxForRange_error_((offset, length), None)
                rect = (box or observation).boundingBox()
                words.append((_fix_amount(part), rect.origin.x, rect.origin.y, rect.size.width, rect.size.height))
                start += len(part)
    return words


def _fix_amount(text: str) -> str:
    """Korrigiert verwechselte Satzzeichen in Beträgen: 4:719,00 und 201;30. Uhrzeiten bleiben."""
    text = re.sub(r"(?<=\d)[:;](?=\d{3}(?:\D|$))", ".", text)
    return re.sub(r"(?<=\d{3})[:;](?=\d{2}$)|(?<=\d);(?=\d{2}$)", ",", text)


def _rows(words: list[Word]) -> list[list[Word]]:
    rows: list[list[Word]] = []
    for word in sorted(words, key=lambda item: -item.middle):
        anchor = rows[-1][0] if rows else None
        if anchor and abs(anchor.middle - word.middle) < min(anchor.height, word.height) / 2:
            rows[-1].append(word)
        else:
            rows.append([word])
    return [sorted(row, key=lambda item: item.left) for row in rows]


def _segments(row: list[Word]) -> list[Word]:
    """Fasst Wörter zusammen, bis eine Lücke wie zwischen Tabellenspalten kommt."""
    segments: list[Word] = []
    for word in row:
        last = segments[-1] if segments else None
        if last and word.left - last.right < word.height * 0.9:
            last.text += f" {word.text}"
            last.right = max(last.right, word.right)
        else:
            segments.append(replace(word))
    return segments


def _blocks(words: list[Word]) -> list[tuple[list[list[Word]], bool]]:
    """Teilt zweispaltigen Fließtext, damit er nicht quer über beide Spalten gelesen wird.

    Der zweite Wert sagt, ob es sich um eine Textspalte handelt.
    """
    rows = _rows(words)
    lines = [_segments(row) for row in rows]
    gutter = _gutter(lines)
    if gutter is None:
        return [(rows, False)]

    blocks: list[tuple[list[list[Word]], bool]] = []
    run: list[int] = []

    def close_run():
        if not run:
            return
        long = [part for index in run for part in lines[index] if len(part.text) >= COLUMN_LINE]
        right = sum(part.left >= gutter - 2 for part in long)
        members = [rows[index] for index in run]
        if right >= 4 and len(long) - right >= 4:
            flat = [word for row in members for word in row]
            blocks.append((_rows([word for word in flat if word.left < gutter - 2]), True))
            blocks.append((_rows([word for word in flat if word.left >= gutter - 2]), True))
        else:
            blocks.append((members, False))
        run.clear()

    for index, line in enumerate(lines):
        if any(part.left < gutter - 2 and part.right > gutter + 2 for part in line):
            # Überschrift, Tabelle oder Bildtext über beide Spalten.
            close_run()
            if blocks and not blocks[-1][1]:
                blocks[-1][0].append(rows[index])
            else:
                blocks.append(([rows[index]], False))
        else:
            run.append(index)
    close_run()
    return blocks


def _gutter(lines) -> float | None:
    """Linker Rand der rechten Textspalte, falls es zwei Spalten mit längeren Zeilen gibt."""
    parts = [part for line in lines for part in line]
    if not parts:
        return None
    left = min(part.left for part in parts)
    width = max(part.right for part in parts) - left
    long = [part for part in parts if len(part.text) >= COLUMN_LINE]
    starts = sorted(part.left for part in long if left + width * 0.4 < part.left < left + width * 0.65)
    if len(starts) < 5:
        return None
    gutter = starts[len(starts) // 5]
    return gutter if sum(part.right <= gutter + 2 for part in long) >= 5 else None


def _layout(rows, text_column=False) -> list[str]:
    """Setzt Zeilen mit Abständen, damit Tabellenspalten untereinander bleiben."""
    if not rows:
        return []
    left = min(row[0].left for row in rows)
    right = max(word.right for row in rows for word in row)
    unit = max(1.0, (right - left) / LAYOUT_COLUMNS)
    line_height = statistics.median(word.height for row in rows for word in row)

    paragraphs: list[list[list[Word]]] = []
    previous = None
    for row in rows:
        if previous is None or previous - row[0].middle > line_height * 1.9:
            paragraphs.append([])
        paragraphs[-1].append(_segments(row))
        previous = row[0].middle

    texts = []
    for paragraph in paragraphs:
        # Einrückung zählt nur neben Spalten, etwa bei umgebrochenen Tabellenzellen.
        table = any(len(line) > 1 for line in paragraph)
        start = min(line[0].left for line in paragraph)
        rendered = []
        for line in paragraph:
            text = " " * round((line[0].left - start) / unit) if table else ""
            for index, part in enumerate(line):
                if index:
                    # In Textspalten sind Lücken meist nur Blocksatz.
                    column = 0 if text_column else round((part.left - start) / unit)
                    text += " " * max(3, column - len(text))
                text += part.text
            rendered.append(text)
        texts.append(_join_hyphens("\n".join(rendered)))
    return texts


def _join_hyphens(text: str) -> str:
    """Fügt am Zeilenende getrennte Wörter zusammen. Nummern wie 2017-001 bleiben unberührt."""
    text = re.sub(r"(?<=[^\W\d_])\x02\s*(?=[a-zäöüß])", "", text)
    return text.replace("\x02", "-").replace("\ufffe", "-")


def _plain_paragraphs(textpage) -> list[str]:
    text = textpage.get_text_range().replace("\r\n", "\n")
    text = _join_hyphens(text)
    return [part.strip() for part in text.split("\n\n") if part.strip()]
