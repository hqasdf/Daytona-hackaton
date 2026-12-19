import unittest

from pydantic import ValidationError

from app.agents.developer import StyleSheet


class StyleSheetTests(unittest.TestCase):
    def test_responsive_styles(self):
        css = "@media (width < 600px) { main { display: grid } }"
        self.assertEqual(StyleSheet(css=css).css, css)

    def test_rejects_incomplete_or_external_styles(self):
        for css in ["main {", "<style>body{}</style>", "@import 'a.css';body{}",
                    "main{background:URL(https://example.com)}", "plain text"]:
            with self.subTest(css=css), self.assertRaises(ValidationError):
                StyleSheet(css=css)
