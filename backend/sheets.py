"""Text and preview rows use the same tab-delimited representation."""
import csv
from contextlib import closing
from io import BytesIO, StringIO

from openpyxl import load_workbook
from openpyxl.utils import get_column_letter

from .office import OFFICE, TABLE, TEXT, checked_package, odf_body, odf_text

MAX_COLUMNS = 1024
MAX_CELLS = 500_000
MAX_TEXT = 12_000_000


def _clean(value):
    return "" if value is None else " ".join(str(value).split())


def _xlsx(data):
    package = checked_package(data)
    # Formula expressions and the last results saved by the spreadsheet application.
    with closing(load_workbook(package, read_only=True, keep_links=False)) as book, closing(
        load_workbook(BytesIO(data), read_only=True, data_only=True, keep_links=False)
    ) as cached:
        for sheet in book.worksheets:
            if sheet.sheet_state != "visible":
                continue
            values = cached[sheet.title]
            sheet.reset_dimensions()
            values.reset_dimensions()
            for number, (row, saved) in enumerate(zip(sheet.rows, values.rows, strict=True), 1):
                cells = []
                for cell, result in zip(row, saved, strict=True):
                    value = cell.value
                    if cell.data_type == "f":
                        value = result.value if result.value is not None else f"Formel: {getattr(value, 'text', value)}"
                    cells.append(_clean(value))
                yield sheet.title, number, cells


def _ods_value(cell):
    shown = " ".join(odf_text(p) for p in cell.iter(TEXT + "p")).strip()
    if shown:
        return _clean(shown)
    for attr in ("string-value", "value", "date-value", "time-value", "boolean-value"):
        value = cell.get(OFFICE + attr)
        if value is not None:
            return _clean(value)
    formula = cell.get(TABLE + "formula")
    return "Formel: " + formula if formula else ""


def _ods(data):
    body = odf_body(checked_package(data), "spreadsheet")
    for sheet in body.findall(TABLE + "table"):
        title = sheet.get(TABLE + "name", "Tabelle")
        number = 1
        for row in sheet.iter(TABLE + "table-row"):
            count = int(row.get(TABLE + "number-rows-repeated", "1"))
            cells = []
            column = 0
            for cell in row:
                if cell.tag not in (TABLE + "table-cell", TABLE + "covered-table-cell"):
                    continue
                copies = int(cell.get(TABLE + "number-columns-repeated", "1"))
                value = _ods_value(cell)
                # ODS often represents all remaining empty columns/rows with one element.
                if value:
                    if column + copies > MAX_COLUMNS or copies < 1:
                        raise ValueError("Too many columns")
                    cells.extend([""] * (column - len(cells)))
                    cells.extend([value] * copies)
                column += max(copies, 1)
            if cells:
                for offset in range(count):
                    yield title, number + offset, cells
            number += max(count, 1)


def _csv(data):
    text = data.decode("utf-8-sig", errors="replace")
    try:
        dialect = csv.Sniffer().sniff(text[:8192], delimiters=",;\t|")
    except csv.Error:
        dialect = csv.excel
    for i, row in enumerate(csv.reader(StringIO(text), dialect), 1):
        yield "CSV", i, [_clean(value) for value in row]


def read(suffix, data):
    rows = {".xlsx": _xlsx, ".ods": _ods, ".csv": _csv}[suffix](data)
    pages = []
    title, header, block = None, None, []
    consumed = chars = 0

    def flush():
        nonlocal chars
        if not block:
            return
        width = max(len(row) for _, row in [header, *block])
        locator = f"{title} · A{block[0][0]}:{get_column_letter(width)}{block[-1][0]}"
        content = [header, *block] if header[0] != block[0][0] else block
        if header[0] != block[0][0]:
            chars += sum(map(len, header[1]))
        if chars > MAX_TEXT:
            raise ValueError("Repeated headers too large")
        lines = ["\t".join([str(index), *cells]) for index, cells in content]
        pages.append({"number": len(pages) + 1, "heading": locator, "paragraphs": lines})
        block.clear()

    for name, number, cells in rows:
        while cells and not cells[-1]:
            cells.pop()
        if not cells:
            continue
        consumed += len(cells)
        chars += sum(map(len, cells))
        if len(cells) > MAX_COLUMNS or consumed > MAX_CELLS or chars > MAX_TEXT:
            raise ValueError("Spreadsheet too large")
        if title != name:
            flush()
            title, header = name, (number, cells)
        block.append((number, cells))
        if len(block) == 20:
            flush()
    flush()
    return pages
