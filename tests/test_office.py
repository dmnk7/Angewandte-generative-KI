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
