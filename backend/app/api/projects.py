"""Versioned project endpoints and replayable run progress."""

import asyncio
import json
from io import BytesIO
from time import monotonic
from typing import Annotated
from urllib.parse import quote
from uuid import uuid4
from zipfile import ZipFile

from fastapi import APIRouter, FastAPI, Header, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, ConfigDict, Field
from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException

from app.agents.base import Text
from app.persistence import StoreError

router = APIRouter(prefix="/api/v1/projects", tags=["projects"])
RUN_PATH = "/{project_id}/runs/{run_id}"
TERMINAL = {"failed", "succeeded", "cancelled"}


class ProjectInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, strict=True)
    name: str = Field(min_length=1, max_length=120)
    idea: Text


class RunInput(BaseModel):
    model_config = ConfigDict(extra="forbid")


def _error(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(status_code=status, content={"error": {
        "code": code, "message": message, "retryable": status in {429, 502, 503, 504},
        "details": {}, "request_id": uuid4().hex,
    }})


def install_handlers(app: FastAPI) -> None:
    @app.exception_handler(StoreError)
    async def store_error(request: Request, exc: StoreError):
        return _error(exc.status, exc.code, exc.message)

    @app.exception_handler(RequestValidationError)
    async def invalid(request: Request, exc: RequestValidationError):
        return _error(422, "INVALID_REQUEST", "Check the request body and headers.")

    @app.exception_handler(HTTPException)
    async def http_error(request: Request, exc: HTTPException):
        if exc.status_code == 404:
            return _error(404, "NOT_FOUND", "Resource not found.")
        return _error(exc.status_code, "INVALID_REQUEST", "The request was rejected.")

    @app.exception_handler(Exception)
    async def unexpected(request: Request, exc: Exception):
        return _error(500, "INTERNAL_ERROR", "The request could not be completed.")


@router.post("", status_code=201)
def create_project(request: Request, body: ProjectInput):
    return request.app.state.store.create_project(body.name, body.idea)


@router.get("/{project_id}")
def get_project(request: Request, project_id: str):
    return request.app.state.store.project(project_id)


@router.post("/{project_id}/runs", status_code=202)
async def start_run(
    request: Request, project_id: str, body: RunInput,
    idempotency_key: Annotated[str, Header(min_length=1, max_length=128, pattern=r"^[!-~]+$")],
):
    return await request.app.state.worker.start(project_id, idempotency_key)


@router.get(RUN_PATH)
def get_run(request: Request, project_id: str, run_id: str):
    return request.app.state.store.run(project_id, run_id)


@router.post(RUN_PATH + "/cancel", status_code=202)
async def cancel_run(request: Request, project_id: str, run_id: str):
    return await request.app.state.worker.cancel(project_id, run_id)


@router.get(RUN_PATH + "/artifacts")
def artifacts(request: Request, project_id: str, run_id: str):
    return {"items": request.app.state.store.run(project_id, run_id)["artifacts"]}


@router.get(RUN_PATH + "/artifacts/{artifact_id}/download")
def download(request: Request, project_id: str, run_id: str, artifact_id: str):
    metadata, content = request.app.state.store.download(project_id, run_id, artifact_id)
    return Response(content, media_type=metadata["media_type"], headers={
        "Content-Disposition": "attachment; filename*=UTF-8''" + quote(metadata["name"], safe=""),
        "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
    })


@router.get(RUN_PATH + "/source")
def source(request: Request, project_id: str, run_id: str):
    store = request.app.state.store
    run = store.run(project_id, run_id)
    archive = next((a for a in run["artifacts"] if a["type"] == "source_archive"), None)
    if not archive or run["status"] != "succeeded":
        raise HTTPException(404, "No completed application.")
    _, content = store.download(project_id, run_id, archive["id"])
    with ZipFile(BytesIO(content)) as bundle:
        files = {name: bundle.read(name).decode("utf-8")
                 for name in ("index.html", "styles.css", "app.js")}
    return JSONResponse(files, headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"})


@router.get(RUN_PATH + "/preview")
def preview(request: Request, project_id: str, run_id: str, response: Response):
    response.headers["Cache-Control"] = "no-store"
    return request.app.state.store.preview(project_id, run_id)


@router.get(RUN_PATH + "/events", response_class=StreamingResponse)
async def events(
    request: Request, project_id: str, run_id: str,
    last_event_id: Annotated[str, Header(pattern=r"^[0-9]{1,18}$")] = "0",
):
    store = request.app.state.store

    def read_batch(after: int):
        # Read status first so that a terminal snapshot always includes its last event.
        status = store.run(project_id, run_id)["status"]
        return status in TERMINAL, store.events(project_id, run_id, after)

    # Validate ownership and cursor before committing HTTP 200.
    cursor = int(last_event_id)
    first = await run_in_threadpool(read_batch, cursor)

    async def stream(after: int):
        terminal, batch = first
        heartbeat = monotonic() + 15
        while True:
            for event in batch:
                after = event["sequence"]
                payload = json.dumps(event, separators=(",", ":"))
                yield f"id: {after}\nevent: {event['type']}\ndata: {payload}\n\n"
            if terminal:
                return
            if monotonic() >= heartbeat:
                yield ": heartbeat\n\n"
                heartbeat = monotonic() + 15
            await asyncio.sleep(0.25)
            terminal, batch = await run_in_threadpool(read_batch, after)

    return StreamingResponse(stream(cursor), media_type="text/event-stream", headers={
        "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no",
    })
