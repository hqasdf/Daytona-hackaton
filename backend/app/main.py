import sqlite3
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.health import router as health_router
from app.api.projects import install_handlers, router as projects_router
from app.core.config import Settings, load_settings
from app.orchestration.worker import Worker
from app.persistence import Store


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = app.state.settings
    path = settings.database_path
    path.parent.mkdir(parents=True, exist_ok=True)
    # A second server must never mark a running server's jobs as interrupted.
    lease = sqlite3.connect(path.with_suffix(".worker.sqlite3"), timeout=0)
    try:
        lease.execute("PRAGMA journal_mode=MEMORY")
        lease.execute("BEGIN EXCLUSIVE")
        store = Store(path)
        store.recover()
        app.state.store = store
        app.state.worker = Worker(store, settings)
        try:
            yield
        finally:
            await app.state.worker.close()
    finally:
        lease.close()


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or load_settings()
    app = FastAPI(title="StartupOS API", version="0.1.0", lifespan=lifespan)
    app.state.settings = settings
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST"],
        allow_headers=["Idempotency-Key", "Last-Event-ID"],
    )
    app.include_router(health_router)
    install_handlers(app)
    app.include_router(projects_router)
    return app


app = create_app()
