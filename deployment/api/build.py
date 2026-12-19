"""Authenticated one-request deployment adapter for the existing five-agent workflow."""

import asyncio
import base64
import json
import os
import secrets
import sys
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import uuid4
from zipfile import ZipFile

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, ValidationError

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from app.core.config import Settings
from app.orchestration.pipeline import run_pipeline
from app.orchestration.previews import Previews
from app.persistence import Store
from app.providers.errors import ProviderError

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)


class Build(BaseModel):
    name: str = Field(min_length=2, max_length=60)
    idea: str = Field(min_length=10, max_length=1000)


def reply(data, status=200):
    return JSONResponse(data, status_code=status, headers={
        "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    })


async def generate(payload: Build, path: Path):
    settings = Settings(
        database_path=path, execution_provider="daytona",
        daytona_api_key=os.environ["DAYTONA_API_KEY"],
        daytona_api_url="https://app.daytona.io/api",
        qwen_api_key=os.environ["QWEN_API_KEY"],
        qwen_base_url="https://ap-southeast-1.maas.qwencloudapi.com/compatible-mode/v1",
        qwen_model="qwen-flash",
    )
    store = Store(path)
    project = store.create_project(payload.name, payload.idea)
    pid = project["id"]
    run, _ = store.start(pid, uuid4().hex)
    rid = run["id"]
    store.begin(rid)
    previews = Previews(store)
    try:
        async with asyncio.timeout(250):
            await run_pipeline(store, settings, run, payload.idea, previews)
    finally:
        await previews.close()
    result = store.finish(rid, "succeeded")
    data = {"name": payload.name, "reports": {}}
    for item in result["artifacts"]:
        _, content = store.download(pid, rid, item["id"])
        if item["type"] == "source_archive":
            data["archive"] = base64.b64encode(content).decode("ascii")
            with ZipFile(BytesIO(content)) as bundle:
                data["source"] = {f: bundle.read(f).decode("utf-8")
                                  for f in ("index.html", "styles.css", "app.js")}
        elif item["type"] in {"research_report","business_strategy","product_requirements","qa_report"}:
            data["reports"][item["type"]] = json.loads(content)
    return data


@app.post("/api/build")
async def build(request: Request):
    key = os.getenv("STARTUPOS_BUILD_CODE", "").strip()
    auth = request.headers.get("authorization", "")
    if not key or not secrets.compare_digest(auth.encode(), f"Bearer {key}".encode()):
        return reply({"error": "Enter your private team access code."}, 401)
    try:
        body = await request.body()
        if len(body) > 12000:
            return reply({"error": "Please shorten your prompt."}, 413)
        payload = Build.model_validate_json(body)
        if len(payload.name.strip()) < 2 or len(payload.idea.strip()) < 10:
            raise ValueError
    except (ValidationError, ValueError):
        return reply({"error": "Provide a project name and 10 to 1000 characters describing the idea."}, 422)
    try:
        with TemporaryDirectory() as directory:
            return reply(await generate(payload, Path(directory) / "build.db"))
    except TimeoutError:
        return reply({"error": "The build timed out. Try one focused workflow."}, 504)
    except ProviderError as error:
        return reply({"error": f"Build failed ({error.code}). Try a shorter prompt."}, 502)
    except Exception:
        return reply({"error": "The remote build could not complete."}, 500)
