"""Daytona Cloud accounts on app.daytona.io, accessed through the SDK v0 namespace."""

import asyncio
import json
import shlex
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import PurePosixPath

from daytona import AsyncDaytona, DaytonaConfig
from daytona.v0 import AsyncSandbox, CreateSandboxFromImageParams, Resources

from app.core.config import Settings

from .daytona import ROOT
from .errors import ProviderError
from .execution import CommandResult, Preview, validate_command, validate_files, validate_path


# v0 exec combines stdout and stderr. Keep them separate and bounded in the sandbox.
_RUN = """
import json, subprocess, sys, threading
def drain(stream, name):
    output[name] = stream.read(65536).decode(errors="replace")
    while stream.read(65536):
        pass
output = {}
proc = subprocess.Popen(sys.argv[1:], stdout=subprocess.PIPE, stderr=subprocess.PIPE)
threads = [threading.Thread(target=drain, args=(pipe, name))
           for pipe, name in [(proc.stdout, "stdout"), (proc.stderr, "stderr")]]
for thread in threads:
    thread.start()
output["exit_code"] = proc.wait()
for thread in threads:
    thread.join()
print(json.dumps(output))
"""


@asynccontextmanager
async def _bounded(seconds: int):
    try:
        async with asyncio.timeout(seconds):
            yield
    except ProviderError:
        raise
    except TimeoutError:
        raise ProviderError("TIMEOUT", "Daytona timed out.", retryable=True) from None
    except Exception:
        raise ProviderError("DAYTONA_ERROR", "Daytona sandbox operation failed.") from None


@dataclass
class _Environment:
    client: AsyncDaytona
    sandbox: AsyncSandbox
    timer: asyncio.TimerHandle
    expires_at: datetime
    serving: bool = False


class DaytonaV0Provider:
    provider = "daytona"
    mode = "live"

    def __init__(self, settings: Settings):
        self.settings = settings
        self.environments: dict[str, _Environment] = {}

    def _get(self, env_id: str) -> _Environment:
        env = self.environments.get(env_id)
        if not env or env.expires_at <= datetime.now(UTC):
            raise ProviderError("NOT_FOUND", "Unknown or expired Daytona sandbox.")
        return env

    async def create_environment(self, run_id: str) -> str:
        key = self.settings.daytona_api_key
        if not key:
            raise ProviderError("PROVIDER_NOT_CONFIGURED", "DAYTONA_API_KEY is required.")
        client = AsyncDaytona(DaytonaConfig(api_key=key.get_secret_value()))
        sandbox = None
        try:
            async with _bounded(105):
                sandbox = await client.v0.create(CreateSandboxFromImageParams(
                    image="python:3.13-slim", resources=Resources(cpu=1, memory=1, disk=3),
                    labels={"app": "startupos", "run": run_id}, os_user="root",
                    auto_stop_interval=5, ephemeral=True, network_block_all=True, public=False,
                ), timeout=90)
                await sandbox.fs.create_folder(ROOT, "755")
                timer = asyncio.get_running_loop().call_later(
                    600, lambda: asyncio.create_task(self.cleanup(sandbox.id))
                )
                self.environments[sandbox.id] = _Environment(
                    client, sandbox, timer, datetime.now(UTC) + timedelta(minutes=10)
                )
                return sandbox.id
        except BaseException:
            try:
                if sandbox:
                    async with _bounded(25):
                        await sandbox.delete(timeout=20)
            finally:
                await client.close()
            raise

    async def write_files(self, env_id: str, files: dict[str, bytes]) -> None:
        validate_files(files)
        sandbox = self._get(env_id).sandbox
        async with _bounded(45):
            for path, data in files.items():
                dest = f"{ROOT}/{path}"
                parent = str(PurePosixPath(dest).parent)
                if parent != ROOT:
                    await sandbox.fs.create_folder(parent, "755")
                await sandbox.fs.upload_file(data, dest, timeout=15)
                await sandbox.fs.set_file_permissions(dest, mode="644")

    async def read_file(self, env_id: str, path: str) -> bytes:
        source = f"{ROOT}/{validate_path(path)}"
        async with _bounded(20):
            return await self._get(env_id).sandbox.fs.download_file(source, 15)

    async def list_files(self, env_id: str) -> list[str]:
        result = await self.execute(env_id, ["find", ".", "-type", "f", "-print"])
        if result.exit_code:
            raise ProviderError("FILE_ERROR", "Cannot list sandbox files.")
        return sorted(validate_path(p.removeprefix("./")) for p in result.stdout.splitlines())

    @staticmethod
    def _unprivileged(argv: list[str]) -> str:
        return shlex.join(["setpriv", "--reuid=nobody", "--regid=nogroup", "--clear-groups",
                           "--no-new-privs", "env", "-i", "PATH=/usr/local/bin:/usr/bin:/bin", *argv])

    async def execute(self, env_id: str, argv: list[str], timeout: int = 15) -> CommandResult:
        validate_command(argv, timeout)
        sandbox = self._get(env_id).sandbox
        cmd = self._unprivileged(["timeout", "-k", "1", str(timeout), "python3", "-I", "-c", _RUN, *argv])
        async with _bounded(timeout + 10):
            result = await sandbox.process.exec(cmd, cwd=ROOT, timeout=timeout + 5)
            if result.exit_code in (124, 137):
                raise ProviderError("TIMEOUT", "Sandbox command exceeded its deadline.")
            if result.exit_code:
                raise ProviderError("COMMAND_FAILED", "Sandbox command failed to start.")
            return CommandResult(**json.loads(result.result))

    async def get_preview(self, env_id: str, port: int = 8000) -> Preview:
        if port != 8000:
            raise ProviderError("INVALID_PORT", "Static previews use port 8000.")
        env = self._get(env_id)
        async with _bounded(25):
            if not env.serving:
                cmd = self._unprivileged(["timeout", "600", "python3", "-I", "-m", "http.server", str(port)])
                await env.sandbox.process.exec(f"nohup {cmd} </dev/null >/dev/null 2>&1 &", cwd=ROOT, timeout=5)
                env.serving = True
            link = await env.sandbox.create_signed_preview_url(port, expires_in_seconds=300)
            expiry = min(env.expires_at, datetime.now(UTC) + timedelta(minutes=5))
            return Preview(link.url, expiry, port)

    async def cleanup(self, env_id: str) -> None:
        env = self.environments.get(env_id)
        if env:
            async with _bounded(35):
                await env.sandbox.delete(timeout=30)
                env.timer.cancel()
                self.environments.pop(env_id, None)
                await env.client.close()
