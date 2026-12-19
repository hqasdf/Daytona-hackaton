"""Asynchronous OpenAI-compatible chat completion with strict output validation."""

import asyncio
import json
from typing import Literal, Protocol

import httpx2
from pydantic import BaseModel, ConfigDict, Field

from app.core.config import Settings

from .errors import ProviderError


class LLMRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    prompt: str = Field(min_length=1, max_length=128_000)
    system: str = Field(default="", max_length=16_000)
    max_tokens: int = Field(default=2048, ge=1, le=8192)
    timeout_seconds: float = Field(default=45, gt=0, le=120)


class LLMResult[T: BaseModel](BaseModel):
    content: T
    model: str
    provider: str
    mode: Literal["live"]
    usage: dict[str, int] = Field(default_factory=dict)


class LLMProvider(Protocol):
    async def generate[T: BaseModel](
        self, request: LLMRequest, schema: type[T]
    ) -> LLMResult[T]: ...


def validate_completion[T: BaseModel](raw: bytes, schema: type[T], model: str) -> LLMResult[T]:
    try:
        response = json.loads(raw)
        choice = response["choices"][0]
        if choice["finish_reason"] != "stop":
            raise ProviderError("INCOMPLETE_OUTPUT", "Qwen did not finish its answer.")
        content = schema.model_validate_json(choice["message"]["content"], strict=True)
        usage = response.get("usage") or {}
        return LLMResult(
            content=content,
            model=model,
            provider="qwen",
            mode="live",
            usage={
                key: usage[key]
                for key in ("prompt_tokens", "completion_tokens", "total_tokens")
                if isinstance(usage, dict) and type(usage.get(key)) is int
            },
        )
    except (ValueError, IndexError, KeyError, TypeError, RecursionError):
        raise ProviderError("INVALID_OUTPUT", "Qwen returned invalid structured output.") from None


class QwenProvider:
    def __init__(self, settings: Settings):
        self.settings = settings

    async def generate[T: BaseModel](
        self, request: LLMRequest, schema: type[T]
    ) -> LLMResult[T]:
        endpoint = self.settings.qwen_base_url
        key = self.settings.qwen_api_key
        model = self.settings.qwen_model
        if not endpoint or not key or not model:
            raise ProviderError(
                "MISSING_CONFIGURATION",
                "Set QWEN_API_KEY, QWEN_BASE_URL and QWEN_MODEL in the backend environment.",
            )
        if (
            endpoint.scheme != "https" or endpoint.username or endpoint.password
            or endpoint.query is not None or endpoint.fragment is not None
        ):
            raise ProviderError("INVALID_CONFIGURATION", "Use a clean HTTPS Qwen base URL.")
        token = key.get_secret_value()
        if not token.isascii() or not token.isprintable() or " " in token:
            raise ProviderError("INVALID_CONFIGURATION", "Check the Qwen key format.")

        output_schema = json.dumps(schema.model_json_schema(), ensure_ascii=False)
        system = f"{request.system}\nReturn only a JSON object matching this schema: {output_schema}"
        payload = {
            "model": model,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": request.prompt},
            ],
            "enable_thinking": False,
            "response_format": {"type": "json_object"},
            "max_tokens": request.max_tokens,
        }
        url = str(endpoint).rstrip("/") + "/chat/completions"
        try:
            async with asyncio.timeout(request.timeout_seconds):
                async with httpx2.AsyncClient(
                    headers={"Authorization": f"Bearer {token}"},
                    timeout=request.timeout_seconds,
                    follow_redirects=False,
                    trust_env=False,
                ) as client:
                    for delay in (0.5, 1.0):
                        try:
                            raw = await self._request(client, url, payload)
                            break
                        except ProviderError as error:
                            if not error.retryable:
                                raise
                        await asyncio.sleep(delay)
                    else:
                        raw = await self._request(client, url, payload)
                    return validate_completion(raw, schema, model)
        except TimeoutError:
            raise ProviderError("TIMEOUT", "Qwen exceeded the deadline.", retryable=True) from None

    @staticmethod
    async def _request(client: httpx2.AsyncClient, url: str, payload: dict) -> bytes:
        try:
            async with client.stream("POST", url, json=payload) as response:
                status = response.status_code
                if status in (401, 403):
                    raise ProviderError("AUTH_FAILED", "Check Qwen credentials and model access.")
                if status == 429:
                    raise ProviderError("RATE_LIMITED", "Qwen rate limit reached.", retryable=True)
                if status != 200:
                    raise ProviderError(
                        "PROVIDER_UNAVAILABLE",
                        f"Qwen returned HTTP {status}.",
                        retryable=status in (408, 500, 502, 503, 504),
                    )
                body = bytearray()
                async for chunk in response.aiter_bytes():
                    if len(body) + len(chunk) > 1_048_576:
                        raise ProviderError("OUTPUT_LIMIT", "Qwen response exceeded 1 MiB.")
                    body.extend(chunk)
                return bytes(body)
        except httpx2.TimeoutException:
            raise ProviderError("TIMEOUT", "Qwen request timed out.", retryable=True) from None
        except httpx2.RequestError:
            raise ProviderError(
                "PROVIDER_UNAVAILABLE", "Qwen connection failed.", retryable=True
            ) from None
