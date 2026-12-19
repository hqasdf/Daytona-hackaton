import shutil
import unittest

from pydantic import ValidationError

from app.agents.developer import StyleSheet, check_browser_source


class BrowserSourceTests(unittest.TestCase):
    def test_rejects_external_placeholders_but_allows_svg_namespace(self):
        check_browser_source({"index.html": b'<svg xmlns="http://www.w3.org/2000/svg"/>',
                              "app.js": b"const dish = 'Rice';"})
        with self.assertRaises(ValueError):
            check_browser_source({"app.js": b"const img = 'https://via.placeholder.com/100';"})

    @unittest.skipUnless(shutil.which("node"), "Node.js required for syntax checks")
    def test_invalid_quotes_and_parse_only(self):
        with self.assertRaises(ValueError):
            check_browser_source({"app.js": b"const stall = 'Cheng's Stall';"})
        check_browser_source({"app.js": b"throw Error('must never be executed');"})


class StyleSheetTests(unittest.TestCase):
    def test_responsive_styles(self):
        css = "@media (width < 600px) { main { display: grid } }"
        self.assertEqual(StyleSheet(css=css).css, css)

    def test_rejects_incomplete_or_external_styles(self):
        for css in ["main {", "<style>body{}</style>", "@import 'a.css';body{}",
                    "main{background:URL(https://example.com)}", "plain text"]:
            with self.subTest(css=css), self.assertRaises(ValidationError):
                StyleSheet(css=css)
