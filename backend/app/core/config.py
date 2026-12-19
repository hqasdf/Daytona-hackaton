import json
import os
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

from dotenv import dotenv_values
from pydantic import AnyHttpUrl, BaseModel, ConfigDict, Field, SecretStr, field_validator

ENV_FILE = Path(__file__).resolve().parents[3] / ".env"


class Settings(BaseModel):
    model_config = ConfigDict(hide_input_in_errors=True)
    database_path: Path = Path(__file__).resolve().parents[2] / "startupos.sqlite3"

    cors_origins: list[str] = Field(
        default_factory=lambda: ["http://localhost:3000", "http://127.0.0.1:3000"]
    )
    # Stage 0 configs with "mock" still start, but the factory refuses to run them.
    llm_provider: Literal["mock", "qwen"] = "qwen"
    execution_provider: Literal["mock", "daytona", "docker"] = "docker"
    research_provider: Literal["mock", "none"] = "none"

    qwen_api_key: SecretStr | None = None
    qwen_base_url: AnyHttpUrl | None = None
    qwen_model: str | None = None
    daytona_api_key: SecretStr | None = None
    daytona_api_url: AnyHttpUrl | None = None

    @field_validator("cors_origins", mode="before")
    @classmethod
    def parse_origins(cls, value: str | list[str]) -> list[str]:
        if isinstance(value, str):
            value = json.loads(value)
        if not isinstance(value, list) or not value:
            raise ValueError("CORS_ORIGINS must be a nonempty JSON list")

        for origin in value:
            if not isinstance(origin, str):
                raise ValueError("Each CORS origin must be a string")
            parsed = urlsplit(origin)
            if (
                parsed.scheme not in {"http", "https"}
                or not parsed.hostname
                or parsed.username is not None
                or parsed.password is not None
                or parsed.path
                or parsed.query
                or parsed.fragment
                or parsed.port == 0
                or origin == "*"
            ):
                raise ValueError("CORS origins must be explicit HTTP(S) origins")
        return value

    @field_validator(
        "qwen_api_key", "qwen_base_url", "qwen_model",
        "daytona_api_key", "daytona_api_url", mode="before"
    )
    @classmethod
    def empty_to_none(cls, value: str | None) -> str | None:
        if isinstance(value, str):
            return value.strip() or None
        return value


def load_settings(env_file: Path = ENV_FILE) -> Settings:
    file_values = dotenv_values(env_file, interpolate=False)
    values = {}
    for field_name in Settings.model_fields:
        env_name = field_name.upper()
        value = os.environ.get(env_name, file_values.get(env_name))
        if value is not None:
            values[field_name] = value
    return Settings.model_validate(values)
