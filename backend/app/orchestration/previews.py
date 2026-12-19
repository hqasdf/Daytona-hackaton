"""Keep verified sandboxes alive only while their signed links are useful."""

import asyncio
import logging
from datetime import UTC, datetime

from app.persistence import Store
from app.providers.errors import ProviderError
from app.providers.execution import ExecutionProvider, Preview


class Previews:
    def __init__(self, store: Store):
        self.store = store
        self.sessions: dict[str, tuple[asyncio.Event, asyncio.Task]] = {}

    def publish(self, rid: str, executor: ExecutionProvider, env_id: str, preview: Preview):
        seconds = (preview.expires_at - datetime.now(UTC)).total_seconds()
        if seconds <= 0:
            raise ProviderError("PREVIEW_EXPIRED", "The preview expired during verification.")
        stop = asyncio.Event()

        async def expire():
            try:
                try:
                    await asyncio.wait_for(stop.wait(), timeout=seconds)
                except TimeoutError:
                    pass
                self.store.revoke_preview(rid)
                try:
                    await executor.cleanup(env_id)
                except Exception:
                    logging.error("Sandbox cleanup failed for run %s", rid)
                    self.store.sandbox(rid, executor.provider, env_id, "cleanup_failed")
                else:
                    self.store.sandbox(rid, executor.provider, env_id, "cleaned")
            finally:
                self.sessions.pop(rid, None)

        self.store.publish_preview(rid, executor.provider, preview)
        self.sessions[rid] = stop, asyncio.create_task(expire())

    async def release(self, rid: str):
        session = self.sessions.get(rid)
        if session:
            stop, task = session
            stop.set()
            await asyncio.shield(task)

    async def close(self):
        await asyncio.gather(*(self.release(rid) for rid in list(self.sessions)))
