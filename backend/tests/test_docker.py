import asyncio
import os
import shutil
import unittest
from urllib.request import urlopen

from app.providers.docker import DockerProvider
from app.providers.errors import ProviderError


class DockerTests(unittest.IsolatedAsyncioTestCase):
    async def test_reject_unknown_environment(self):
        provider = DockerProvider()
        with self.assertRaises(ProviderError) as failure:
            await provider.execute("unowned", ["pwd"])
        self.assertEqual(failure.exception.code, "NOT_FOUND")

    @unittest.skipIf(shutil.which("docker"), "Docker CLI is installed")
    async def test_missing_cli(self):
        with self.assertRaises(ProviderError) as failure:
            await DockerProvider().create_environment("unavailable")
        self.assertEqual(failure.exception.code, "PROVIDER_UNAVAILABLE")

    @unittest.skipUnless(os.getenv("RUN_LIVE_DOCKER") == "1", "Set RUN_LIVE_DOCKER=1")
    async def test_live_container(self):
        provider = DockerProvider()
        env_id = await provider.create_environment("smoke")
        try:
            html = b"<h1>StartupOS</h1>"
            files = {"index.html": html, "css/base.css": b"body { color: navy }"}
            await provider.write_files(env_id, files)
            self.assertEqual(await provider.list_files(env_id), sorted(files))
            self.assertEqual(await provider.read_file(env_id, "index.html"), html)
            result = await provider.execute(env_id, ["id", "-u"])
            self.assertEqual(result.exit_code, 0)
            self.assertEqual(result.stdout.strip(), "10001")
            link = await provider.execute(env_id, ["ln", "-s", "/etc/passwd", "unsafe"])
            self.assertEqual(link.exit_code, 0)
            with self.assertRaises(ProviderError):
                await provider.read_file(env_id, "unsafe")
            preview = await provider.get_preview(env_id)

            def fetch_preview():
                with urlopen(preview.url, timeout=8) as response:
                    return response.read()

            self.assertEqual(await asyncio.to_thread(fetch_preview), html)
            with self.assertRaises(ProviderError) as timeout:
                await provider.execute(env_id, ["sleep", "10"], timeout=1)
            self.assertEqual(timeout.exception.code, "TIMEOUT")
        finally:
            await provider.cleanup(env_id)
            await provider.cleanup(env_id)
