import os
import unittest
from typing import Literal

from pydantic import BaseModel, ValidationError

from app.core.config import Settings, load_settings
from app.providers.errors import ProviderError
from app.providers.qwen import LLMRequest, QwenProvider, validate_completion


class Probe(BaseModel):
    status: Literal["ok"]


class QwenTests(unittest.IsolatedAsyncioTestCase):
    def test_request_limits(self):
        for fields in (
            {"prompt": "  "},
            {"prompt": "x", "max_tokens": 8193},
            {"prompt": "x", "timeout_seconds": 0},
            {"prompt": "x", "timeout_seconds": float("inf")},
        ):
            with self.subTest(fields=fields), self.assertRaises(ValidationError):
                LLMRequest(**fields)

    async def test_missing_configuration_at_use(self):
        provider = QwenProvider(Settings(qwen_api_key="private-value"))
        with self.assertRaises(ProviderError) as caught:
            await provider.generate(LLMRequest(prompt="Status?"), Probe)
        self.assertEqual(caught.exception.code, "MISSING_CONFIGURATION")
        self.assertNotIn("private-value", str(caught.exception))
        self.assertFalse(caught.exception.retryable)

    async def test_unsafe_endpoint_rejected_before_request(self):
        for endpoint in ("http://example.org", "https://example.org/v1?key=private-value"):
            with self.subTest(endpoint=endpoint):
                settings = Settings(
                    qwen_base_url=endpoint, qwen_api_key="private-value", qwen_model="qwen"
                )
                with self.assertRaises(ProviderError) as caught:
                    await QwenProvider(settings).generate(LLMRequest(prompt="Status?"), Probe)
                self.assertEqual(caught.exception.code, "INVALID_CONFIGURATION")
                self.assertNotIn("private-value", str(caught.exception))

    def test_malformed_input_rejected_without_echo(self):
        for raw in (b"private-value", b"[]", b'{"choices":[]}'):
            with self.subTest(raw=raw), self.assertRaises(ProviderError) as caught:
                validate_completion(raw, Probe, "qwen")
            self.assertEqual(caught.exception.code, "INVALID_OUTPUT")
            self.assertNotIn("private-value", str(caught.exception))

    @unittest.skipUnless(os.getenv("RUN_LIVE_QWEN") == "1", "Requires opt-in Qwen API call")
    async def test_live_structured_output(self):
        provider = QwenProvider(load_settings())
        request = LLMRequest(prompt="Return status ok.", max_tokens=64)
        result = await provider.generate(request, Probe)
        self.assertEqual(result.content.status, "ok")
        self.assertEqual(result.mode, "live")
        self.assertEqual(result.provider, "qwen")
