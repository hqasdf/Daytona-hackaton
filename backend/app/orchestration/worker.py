import asyncio
import logging
from uuid import uuid4

from app.core.config import Settings
from app.persistence import Store
from app.providers.errors import ProviderError

from .pipeline import run_pipeline
from .previews import Previews

logger = logging.getLogger(__name__)


def _failure(code: str, message: str, retryable: bool) -> dict:
    return dict(code=code, message=message, retryable=retryable,
                details={}, request_id=uuid4().hex)


class Worker:
    """One active workflow per laptop. SQLite arbitrates duplicate requests."""

    def __init__(self, store: Store, settings: Settings):
        self.store = store
        self.settings = settings
        self.previews = Previews(store)
        self.slot = asyncio.Semaphore(1)
        self.jobs: dict[str, asyncio.Task] = {}
        self.active: str | None = None

    async def start(self, pid: str, key: str) -> dict:
        run, created = self.store.start(pid, key)
        if created:
            rid = run["id"]
            job = asyncio.create_task(self._run(run), name=f"workflow-{rid}")
            self.jobs[rid] = job
            job.add_done_callback(lambda completed: self._forget(rid, completed))
        return run

    def _forget(self, rid: str, job: asyncio.Task) -> None:
        self.jobs.pop(rid, None)
        if not job.cancelled() and job.exception():
            logger.error("Could not persist final state for %s", job.get_name())

    async def cancel(self, pid: str, rid: str) -> dict:
        run = self.store.cancel(pid, rid)
        if run["status"] != "cancelling":
            return run
        job = self.jobs.get(rid)
        if job and not job.cancelling():
            job.cancel()
        # A queued coroutine may be cancelled before it ever enters _run.
        if self.active != rid:
            return self.store.finish(rid, "cancelled")
        return run

    async def _run(self, run: dict) -> None:
        rid = run["id"]
        async with self.slot:
            if not self.store.begin(rid):
                return
            self.active = rid
            status, error = "succeeded", None
            try:
                idea = self.store.project(run["project_id"])["idea"]
                async with asyncio.timeout(600):
                    await run_pipeline(self.store, self.settings, run, idea, self.previews)
            except asyncio.CancelledError:
                status = "cancelled"
            except TimeoutError:
                status = "failed"
                error = _failure("TIMEOUT", "Workflow exceeded ten minutes.", True)
            except ProviderError as exc:
                status = "failed"
                error = _failure(exc.code, exc.message, exc.retryable)
            except Exception as exc:
                logger.error("Run %s failed (%s)", rid, type(exc).__name__)
                status = "failed"
                error = _failure("INTERNAL_ERROR", "Workflow execution failed.", False)
            finally:
                self.active = None
            self.store.finish(rid, status, error)
            if status != "succeeded":
                await self.previews.release(rid)

    async def close(self) -> None:
        jobs = list(self.jobs.values())
        for job in jobs:
            if not job.cancelling():
                job.cancel()
        await asyncio.gather(*jobs, return_exceptions=True)
        await self.previews.close()
        self.store.recover()
