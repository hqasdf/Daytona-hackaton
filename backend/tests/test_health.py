import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.config import Settings, load_settings
from app.main import create_app


class HealthTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(create_app(Settings()))

    def tearDown(self):
        self.client.close()

    def test_health(self):
        response = self.client.get("/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok", "service": "startupos-api"})

    def test_local_cors(self):
        for origin in ("http://localhost:3000", "http://127.0.0.1:3000"):
            with self.subTest(origin=origin):
                response = self.client.get("/health", headers={"Origin": origin})
                self.assertEqual(response.headers["access-control-allow-origin"], origin)

    def test_unlisted_origin(self):
        response = self.client.get("/health", headers={"Origin": "https://other.example"})
        self.assertNotIn("access-control-allow-origin", response.headers)

    def test_startup_without_credentials(self):
        with tempfile.TemporaryDirectory() as directory, patch.dict(os.environ, {}, clear=True):
            settings = load_settings(Path(directory) / ".env")
            settings.database_path = Path(directory) / "test.sqlite3"
            self.assertIsNone(settings.qwen_api_key)
            self.assertIsNone(settings.daytona_api_key)
            with TestClient(create_app(settings)) as client:
                self.assertEqual(client.get("/health").status_code, 200)

    def test_configuration_validation(self):
        with self.assertRaises(ValidationError):
            Settings(cors_origins=["*"])
        with self.assertRaises(ValidationError):
            Settings(execution_provider="host")

    def test_env_override(self):
        with tempfile.TemporaryDirectory() as directory, patch.dict(
            os.environ, {"LLM_PROVIDER": "mock"}, clear=True
        ):
            env_file = Path(directory) / ".env"
            env_file.write_text('LLM_PROVIDER=qwen\nQWEN_API_KEY=\n')
            settings = load_settings(env_file)
            self.assertEqual(settings.llm_provider, "mock")
            self.assertIsNone(settings.qwen_api_key)
