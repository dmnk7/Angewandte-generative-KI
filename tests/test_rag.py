import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from langchain_core.embeddings import DeterministicFakeEmbedding, Embeddings

from backend import hybrid, pdf_text, rag


class GardenEmbeddings(Embeddings):
    """Kontrollierte Vektorsuche: Rasenmäher liegen immer vor allen anderen Abschnitten."""

    def embed_documents(self, texts):
        return [[1.0, 0.0] if "Rasenmäher" in text else [0.0, 1.0] for text in texts]

    def embed_query(self, text):
        return [1.0, 0.0]


def write_pdf(path: Path, text: str):
    content = f"BT /F1 12 Tf 72 720 Td ({text}) Tj ET"
    objects = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> >>",
        f"<< /Length {len(content)} >>\nstream\n{content}\nendstream",
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    parts = ["%PDF-1.1\n"]
    offsets = [0]
    for index, body in enumerate(objects, start=1):
        offsets.append(sum(len(part.encode("latin-1")) for part in parts))
        parts.append(f"{index} 0 obj\n{body}\nendobj\n")
    xref = sum(len(part.encode("latin-1")) for part in parts)
    parts.append(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n")
    for offset in offsets[1:]:
        parts.append(f"{offset:010d} 00000 n \n")
    parts.append(f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n")
    path.write_bytes("".join(parts).encode("latin-1"))


class RagTests(unittest.TestCase):
    def setUp(self):
        self.data = tempfile.TemporaryDirectory()
        self.folder = tempfile.TemporaryDirectory()
        rag.configure(Path(self.data.name), embeddings=DeterministicFakeEmbedding(size=32))

    def tearDown(self):
        self.data.cleanup()
        self.folder.cleanup()

    def index_pages(self, texts):
        (Path(self.folder.name) / "ausweis.pdf").touch()
        pages = [dict(number=i, paragraphs=[text]) for i, text in enumerate(texts, 1)]
        with patch.object(rag, "_extract_pages", return_value=pages):
            rag.build_index([self.folder.name], 400, "test")
        return rag.list_documents()[0]["id"]

    def test_front_hit_includes_separately_citable_back(self):
        doc_id = self.index_pages(["Führerschein ABC-7788", "B 01.02.03"])
        sources = rag.retrieve_sources("ABC-7788", 1)
        self.assertEqual([s["page"] for s in sources], [1, 2])
        self.assertIn("01.02.03", rag.format_context(sources))
        self.assertEqual(rag.cited_sources(sources, "Datum [2]"), [sources[1]])
        history = hybrid.FollowUp("ABC-7788", ((doc_id, 1),))
        self.assertTrue(hybrid.is_follow_up("Weitere Details?"))
        for question in ("Was steht auf der Rückseite?", "Seite 2?", "What is on the back?"):
            self.assertTrue(hybrid.is_follow_up(question))
            result = rag.retrieve_sources(question, 1, follow_up=history)
            self.assertEqual([s["page"] for s in result], [2, 1])

    def test_neighbors_and_explicit_page_beyond_hits(self):
        doc_id = self.index_pages(["Start", "ABC-7788", "Mitte", "Anhang", "Ende"])
        sources = rag.retrieve_sources("ABC-7788", 1)
        self.assertEqual([s["page"] for s in sources], [2, 1, 3])
        history = hybrid.FollowUp("ABC-7788", ((doc_id, 2),))
        result = rag.retrieve_sources("Seite 5?", 1, follow_up=history)
        self.assertEqual(result[0]["text"], "Ende")
        self.assertEqual(len(result), len({s["page"] for s in result}))

    def test_extra_pages_cannot_displace_hits_or_exceed_budget(self):
        self.index_pages(["ABC-7788", "z" * 100])
        with patch.object(rag, "CONTEXT_CHARS", 50):
            sources = rag.retrieve_sources("ABC-7788", 1)
        self.assertEqual([s["page"] for s in sources], [1])

    def test_indexes_folder_and_finds_passage(self):
        root = Path(self.folder.name)
        (root / "notiz.txt").write_text(
            "Der interne Laborcode lautet ZIRKON-4419 und gilt nur für den Prototyp.",
            encoding="utf-8",
        )
        write_pdf(root / "vertrag.pdf", "Die Kaution betraegt 2340 Euro.")

        result = rag.build_index([str(root)], 400, "test-embed")
        self.assertGreaterEqual(result["documents"], 2)
        self.assertGreater(result["chunks"], 0)

        documents = rag.list_documents()
        names = {item["name"] for item in documents}
        self.assertEqual(names, {"notiz.txt", "vertrag.pdf"})
        note = next(item for item in documents if item["name"] == "notiz.txt")
        self.assertEqual(note["status"], "indexed")
        self.assertTrue(note["pageText"][0]["paragraphs"])

        sources = rag.retrieve_sources("Wie lautet der Laborcode?", 3)
        self.assertTrue(sources)
        self.assertEqual(sources[0]["marker"], 1)
        self.assertTrue(any("ZIRKON-4419" in source["snippet"] or source["docId"] == note["id"] for source in sources))
        self.assertIn("docId", sources[0])
        self.assertGreaterEqual(sources[0]["page"], 1)

    def test_keyword_search_can_rescue_a_miss_outside_the_vector_pool(self):
        root = Path(self.folder.name)
        rag.configure(self.data.name, embeddings=GardenEmbeddings())
        for number in range(2, 9):
            (root / f"{number}.txt").write_text(
                f"Rechnung MM-2017-{number:03d} Max Mustermann GmbH Rasenmäher 100,00 Euro", encoding="utf-8")
        (root / "1.txt").write_text(
            "Rechnung MM-2017-001 Moritz Mustermann GmbH Tannendünger 12.083,20 €", encoding="utf-8")
        rag.build_index([self.folder.name], 400, "test-embed")

        for question in ("Wie hoch ist Rechnung mm-2017-001?", "Auf welcher Rechnung stehen 12083,20 Euro?",
                         "Was hat Moritz Mustermann GmbH gekauft?", '„TANNENDÜNGER“?'):
            with self.subTest(question=question):
                sources = rag.retrieve_sources(question, 1)
                self.assertEqual([source["name"] for source in sources], ["1.txt"])
                self.assertEqual(sources[0]["marker"], 1)

    def test_hybrid_keeps_semantic_results_and_reopens_existing_index(self):
        root = Path(self.folder.name)
        (root / "garten.txt").write_text("Rasenmäher", encoding="utf-8")
        (root / "code.txt").write_text("ZIRKON-4419", encoding="utf-8")
        rag.configure(self.data.name, embeddings=GardenEmbeddings())
        rag.build_index([self.folder.name], 400, "test-embed")
        rag.configure(self.data.name, embeddings=GardenEmbeddings())

        sources = rag.retrieve_sources("Welche Gartengeräte?", 1)
        self.assertEqual(sources[0]["name"], "garten.txt")
        sources = rag.retrieve_sources("Gartengeräte ZIRKON-4419", 2)
        self.assertEqual([source["name"] for source in sources], ["code.txt", "garten.txt"])
        self.assertTrue(all(0 <= source["score"] <= 1 for source in sources))

        # Nach der Neuindexierung darf der alte Code nicht mehr auf die alte Abschnitts-ID zeigen.
        (root / "code.txt").write_text("Neuer Inhalt", encoding="utf-8")
        rag.build_index([self.folder.name], 400, "test-embed")
        self.assertEqual(rag.retrieve_sources("ZIRKON-4419", 1)[0]["name"], "garten.txt")

    def test_model_sees_whole_page_and_ui_gets_short_snippet(self):
        rows = [f"{number} kg Artikel Nummer{number:03d}    {number},00 €" for number in range(1, 61)]
        text = "Rechnung an die Moritz Mustermann GmbH\n" + "\n".join(rows)
        (Path(self.folder.name) / "rechnung.txt").write_text(text, encoding="utf-8")
        rag.build_index([self.folder.name], 400, "test-embed")

        sources = rag.retrieve_sources("Welche Artikel hat die GmbH gekauft?", 1)
        context = rag.format_context(sources)
        self.assertIn("Datei: rechnung.txt", context)
        for row in rows:
            self.assertIn(row, context)
        shown = rag.public_sources(sources)[0]
        self.assertNotIn("text", shown)
        self.assertLessEqual(len(shown["snippet"]), rag.SNIPPET_CHARS + 2)
        self.assertTrue(shown["snippet"].endswith(" …"))

    def test_context_stays_within_budget_without_cutting_passages(self):
        words = [f"Wort{number:05d}" for number in range(6000)]
        (Path(self.folder.name) / "lang.txt").write_text(" ".join(words), encoding="utf-8")
        rag.build_index([self.folder.name], 2000, "test-embed")
        sources = rag.retrieve_sources("Wort", 20)
        self.assertGreater(len(sources), 1)
        self.assertLessEqual(sum(len(source["text"]) for source in sources), rag.CONTEXT_CHARS)
        for source in sources:
            self.assertLessEqual(set(source["text"].split()), set(words))

    def test_reindexes_repeatedly_and_keeps_answering(self):
        note = Path(self.folder.name) / "notiz.txt"
        for content in ("Erste Fassung", "Zweite, längere Fassung", "Dritte und letzte Fassung"):
            note.write_text(content, encoding="utf-8")
            rag.build_index([self.folder.name], 400, "test-embed")
            self.assertIn(content, rag.format_context(rag.retrieve_sources("Fassung", 3)))

    def test_original_file_only_for_indexed_documents(self):
        path = Path(self.folder.name) / "vertrag.pdf"
        write_pdf(path, "Die Kaution betraegt 2340 Euro.")
        rag.build_index([self.folder.name], 400, "test-embed")
        document = rag.list_documents()[0]
        self.assertEqual(rag.document_path(document["id"]), path.resolve())
        self.assertIsNone(rag.document_path("../../etc/passwd"))
        path.unlink()
        self.assertIsNone(rag.document_path(document["id"]))

    def test_ocr_amounts_are_repaired_but_times_kept(self):
        for raw, fixed in {"4:719,00": "4.719,00", "201:30": "201,30", "201;30": "201,30",
                           "12:30": "12:30", "08:15:30": "08:15:30", "1.518": "1.518"}.items():
            self.assertEqual(pdf_text._fix_amount(raw), fixed)

    def test_rejects_missing_folder(self):
        with self.assertRaises(rag.IndexProblem):
            rag.build_index(["/dieser/ordner/fehlt"], 400, "test-embed")
