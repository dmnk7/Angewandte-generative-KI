import unittest
from email.message import EmailMessage

from backend import readers


class ReaderTests(unittest.TestCase):
    def test_mail_ignores_attachment_and_decodes_body(self):
        message = EmailMessage()
        message["Subject"] = "Prüfung"
        message.set_content("<p>Grüße</p><script>hidden</script>", subtype="html")
        message.add_attachment(b"secret", maintype="text", subtype="plain", filename="other.txt")
        text = str(readers.read(".eml", message.as_bytes()))
        self.assertIn("Prüfung", text)
        self.assertIn("Grüße", text)
        self.assertNotIn("hidden", text)
        self.assertNotIn("secret", text)

    def test_markdown_sections(self):
        pages = readers.read(".md", b"# Eins\nA\n## Zwei\nB")
        self.assertEqual(pages[1]["heading"], "## Zwei")
        self.assertIn("B", pages[1]["paragraphs"])
