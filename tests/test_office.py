from io import BytesIO
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

from docx import Document
from fastapi import UploadFile
from langchain_core.embeddings import DeterministicFakeEmbedding

from backend import office, rag, uploads


def odf(kind, xml):
    data = BytesIO()
    with ZipFile(data, "w") as archive:
        archive.writestr("mimetype", "application/vnd.oasis.opendocument." + kind)
        archive.writestr("content.xml", f"""<office:document-content
          xmlns:office="{office.OFFICE[1:-1]}" xmlns:text="{office.TEXT[1:-1]}"
          xmlns:table="{office.TABLE[1:-1]}"><office:body><office:{kind}>
          {xml}</office:{kind}></office:body></office:document-content>""")
    return data.getvalue()


def word():
    data = BytesIO()
    doc = Document()
    doc.sections[0].header.paragraphs[0].text = "Buchhaltung"
    doc.add_heading("Abrechnung", level=1)
    doc.add_paragraph("Zahlung im April")
    row = doc.add_table(rows=1, cols=2).rows[0]
    row.cells[0].text = "Code"
    row.cells[1].text = "LUNA-5783"
    doc.sections[0].footer.paragraphs[0].text = "Intern"
    doc.save(data)
    return data.getvalue()


class OfficeTests(unittest.TestCase):
    def setUp(self):
        tmp = self.enterContext(tempfile.TemporaryDirectory())
        self.root = Path(tmp) / "docs"
        self.root.mkdir()
        rag.configure(Path(tmp) / "index", embeddings=DeterministicFakeEmbedding(size=32))

    def verify(self, name, data, heading, code):
        doc = uploads.upload(UploadFile(BytesIO(data), filename=name), uploads.UploadLimits())
        self.assertIn(heading, doc.headings)
        hit = next(s for s in doc.sources() if code in s["text"])
        self.assertEqual(hit["locator"], heading)
        (self.root / name).write_bytes(data)
        result = rag.build_index([str(self.root)], 400, "test")
        self.assertEqual(result["failed"], 0)
        found = rag.retrieve_sources(code, 5)
        self.assertTrue(any(code in item["text"] and item["locator"] == heading for item in found))
        return doc

    def test_docx(self):
        doc = self.verify("example.DOCX", word(), "Abrechnung", "LUNA-5783")
        self.assertIn("Buchhaltung", doc.pages[0])
        self.assertIn("Intern", doc.pages[-1])

    def test_odt(self):
        data = odf("text", """<text:h>Vertrag</text:h><text:p>Ein<text:s/>Test</text:p>
          <table:table><table:table-row><table:table-cell><text:p>ODT-3952</text:p>
          </table:table-cell></table:table-row></table:table>""")
        doc = self.verify("example.odt", data, "Vertrag", "ODT-3952")
        self.assertIn("Ein Test", doc.pages[0])

    def test_xlsx(self):
        from openpyxl import Workbook
        book = Workbook()
        book.active.append(["Andere Daten"])
        sheet = book.create_sheet("Reisen")
        sheet.append(["Ziel", "Code", "Preis"])
        sheet.append(["Bonn", "ZUG-7825", "=5+5"])
        data = BytesIO()
        book.save(data)
        doc = self.verify("reise.xlsx", data.getvalue(), "Reisen · A1:C2", "ZUG-7825")
        self.assertIn("Formel: =5+5", doc.pages[1])
        self.assertIn("Ziel\tCode", doc.pages[1])

    def test_ods(self):
        data = odf("spreadsheet", """<table:table table:name="Lager"><table:table-row>
            <table:table-cell><text:p>Art</text:p></table:table-cell>
            <table:table-cell><text:p>Menge</text:p></table:table-cell></table:table-row>
            <table:table-row table:number-rows-repeated="2">
            <table:table-cell><text:p>BOX-4592</text:p></table:table-cell>
            <table:table-cell office:value="42"/>
            <table:table-cell table:number-columns-repeated="1000000"/></table:table-row>
            <table:table-row table:number-rows-repeated="1000000"/></table:table>""")
        doc = self.verify("lager.ods", data, "Lager · A1:B3", "BOX-4592")
        self.assertIn("3\tBOX-4592\t42", doc.pages[0])

    def test_csv(self):
        data = "Code;Betrag\n" + "Test;25,00\n" * 19 + "INV-7335;43,99\n"
        doc = self.verify("zahlen.csv", data.encode(), "CSV · A21:B21", "INV-7335")
        self.assertIn("Code\tBetrag", doc.pages[1])
        self.assertIn("43,99", doc.pages[1])

    def test_skip_office_lock_files(self):
        (self.root / "~$report.docx").write_bytes(b"locked")
        (self.root / ".~lock.report.odt#").write_bytes(b"locked")
        self.assertEqual(list(rag._iter_files(self.root)), [])
