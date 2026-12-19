import asyncio
import os
import unittest
from datetime import UTC, datetime
from uuid import uuid4

import httpx2

from app.core.config import Settings, load_settings
from app.providers.daytona import DaytonaProvider
from app.providers.factory import execution_provider
from app.providers.errors import ProviderError


class DaytonaTests(unittest.IsolatedAsyncioTestCase):
    async def test_unconfigured_fails_at_use(self):
        provider = DaytonaProvider(Settings())
        with self.assertRaises(ProviderError) as failure:
            await provider.create_environment("unconfigured")
        self.assertEqual(failure.exception.code, "PROVIDER_NOT_CONFIGURED")

    async def test_unknown_environment_is_local_and_cleanup_idempotent(self):
        provider = DaytonaProvider(Settings())
        with self.assertRaises(ProviderError) as failure:
            await provider.list_files("unowned")
        self.assertEqual(failure.exception.code, "NOT_FOUND")
        await provider.cleanup("unowned")
        await provider.cleanup("unowned")

    async def test_invalid_inputs_fail_before_network(self):
        provider = DaytonaProvider(Settings())
        for call, code in [
            (provider.read_file("unowned", "../secret"), "INVALID_PATH"),
            (provider.write_files("unowned", {"/root/file": b"x"}), "INVALID_PATH"),
            (provider.execute("unowned", ["ls"], timeout=0), "INVALID_COMMAND"),
            (provider.get_preview("unowned", 22), "INVALID_PORT"),
        ]:
            with self.subTest(code=code), self.assertRaises(ProviderError) as failure:
                await call
            self.assertEqual(failure.exception.code, code)

    @unittest.skipUnless(os.getenv("RUN_LIVE_DAYTONA") == "1", "Live Daytona test disabled")
    async def test_live_sandbox(self):
        provider = execution_provider(load_settings().model_copy(update={"execution_provider": "daytona"}))
        env_id = await provider.create_environment(str(uuid4()))
        try:
            files = {"index.html": b"<p>StartupOS live preview</p>", "assets/test.txt": b"ok"}
            await provider.write_files(env_id, files)
            self.assertEqual(await provider.list_files(env_id), sorted(files))
            self.assertEqual(await provider.read_file(env_id, "assets/test.txt"), b"ok")
            result = await provider.execute(env_id, [
                "python3", "-I", "-c",
                "import os, sys; assert os.getuid() != 0; print('out'); print('err', file=sys.stderr)",
            ])
            self.assertEqual(result.exit_code, 0)
            self.assertEqual(result.stdout.strip(), "out")
            self.assertEqual(result.stderr.strip(), "err")
            blocked = await provider.execute(env_id, ["ln", "-s", "/etc/passwd", "escape"])
            self.assertNotEqual(blocked.exit_code, 0)
            preview = await provider.get_preview(env_id)
            self.assertGreater(preview.expires_at, datetime.now(UTC))
            async with httpx2.AsyncClient(timeout=5, follow_redirects=True) as client:
                for _ in range(5):
                    try:
                        response = await client.get(preview.url)
                        if response.status_code == 200 and response.content == files["index.html"]:
                            break
                    except httpx2.HTTPError:
                        pass
                    await asyncio.sleep(0.5)
                else:
                    self.fail("Signed preview did not return the uploaded HTML.")
        finally:
            await provider.cleanup(env_id)
        await provider.cleanup(env_id)
