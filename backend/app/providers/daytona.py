"""Private, short-lived Daytona Cloud sandboxes using the async v2 SDK."""

import asyncio
from contextlib import asynccontextmanager, suppress
from dataclasses import dataclass, field
from pathlib import PurePosixPath
from uuid import uuid4

from daytona import (
    DEFAULT_V2_API_URL,
    AsyncDaytona,
    DaytonaAuthenticationError,
    DaytonaConfig,
    DaytonaError,
    DaytonaForbiddenError,
    DaytonaGoneError,
    DaytonaNotFoundError,
    DaytonaTimeoutError,
)
from daytona.v2 import AsyncSandbox, Resources

from app.core.config import Settings

from .errors import ProviderError
from .execution import CommandResult, Preview, validate_command, validate_files, validate_path

ROOT = "/srv/startupos"
MAX_OUTPUT = 65536


@asynccontextmanager
async def _deadline(seconds: int):
    try:
        async with asyncio.timeout(seconds):
            yield
    except (DaytonaTimeoutError, TimeoutError):
        raise ProviderError("TIMEOUT", "Daytona operation timed out.", retryable=True) from None
    except (DaytonaAuthenticationError, DaytonaForbiddenError):
        raise ProviderError("PROVIDER_AUTH", "Daytona denied access.") from None
    except DaytonaError:
        raise ProviderError("PROVIDER_UNAVAILABLE", "Daytona operation failed.") from None


@dataclass
class _Environment:
    client: AsyncDaytona
    sandbox: AsyncSandbox
    preview_port: int | None = None
    preview_lock: asyncio.Lock = field(default_factory=asyncio.Lock)


class DaytonaProvider:
    provider = "daytona"
    mode = "live"

    def __init__(self, settings: Settings):
        self._settings = settings
        self._environments: dict[str, _Environment] = {}

    def _environment(self, env_id: str) -> _Environment:
        if env_id not in self._environments:
            raise ProviderError("NOT_FOUND", "Unknown Daytona environment.")
        return self._environments[env_id]

    async def create_environment(self, run_id: str) -> str:
        key = self._settings.daytona_api_key
        if not key:
            raise ProviderError("PROVIDER_NOT_CONFIGURED", "DAYTONA_API_KEY is required.")
        url = self._settings.daytona_api_url
        if url and str(url).rstrip("/") != DEFAULT_V2_API_URL:
            raise ProviderError("PROVIDER_NOT_CONFIGURED", "Use Daytona Cloud with the v2 SDK.")

        client = AsyncDaytona(DaytonaConfig(api_key=key.get_secret_value()))
        sandbox = None
        try:
            async with _deadline(75):
                sandbox = await client.v2.create(
                    "python:3.12",
                    labels={"app": "startupos", "run": run_id},
                    idempotency_key=str(uuid4()),
                    persistent=False,
                    resources=Resources(
                        cpu=1, cpu_max=1, memory_mib=1024, memory_max_mib=1024,
                        disk_mib=3072, disk_max_mib=3072,
                    ),
                    lifecycle_policy={"timeout_seconds": 600, "on_timeout": "delete"},
                    network_policy={"block_all": True},
                    wait_seconds=60,
                    user="root",
                )
                # Provision a root-owned tree. Only the SDK writes files. Commands and
                # the preview run as nobody, so they cannot substitute symlinks.
                await sandbox.fs.mkdir(ROOT, mode="0755")
                self._environments[sandbox.id] = _Environment(client, sandbox)
                return sandbox.id
        except BaseException:
            if sandbox is not None:
                with suppress(DaytonaError, TimeoutError):
                    async with asyncio.timeout(15):
                        await sandbox.delete(timeout=10)
            await client.close()
            raise

    async def write_files(self, env_id: str, files: dict[str, bytes]) -> None:
        validate_files(files)
        sandbox = self._environment(env_id).sandbox
        if any(len(path.split("/")) > 32 for path in files):
            raise ProviderError("INVALID_PATH", "Daytona supports up to 32 path levels.")
        upload = {f"{ROOT}/{path}": data for path, data in files.items()}
        parents = sorted({str(PurePosixPath(path).parent) for path in upload})
        async with _deadline(30):
            # Fixed provisioning commands, with no shell interpolation. mkdir -p
            # handles nested directories and repeated uploads during repairs.
            folders = await sandbox.process.run(
                argv=["/bin/mkdir", "-p", "--", *parents], execution_timeout=5,
            )
            if folders.exit_code != 0:
                raise ProviderError("WRITE_FAILED", "Could not create source directories.")
            result = await sandbox.fs.write_many(upload, atomic=True)
            if result.errors or len(result.files) != len(files):
                raise ProviderError("WRITE_FAILED", "Daytona file upload was incomplete.")
            permissions = await sandbox.process.run(
                argv=["/bin/chmod", "-R", "u=rwX,go=rX", "--", ROOT], execution_timeout=5,
            )
            if permissions.exit_code != 0:
                raise ProviderError("WRITE_FAILED", "Could not secure source permissions.")

    async def read_file(self, env_id: str, path: str) -> bytes:
        source = f"{ROOT}/{validate_path(path)}"
        async with _deadline(15):
            return await self._environment(env_id).sandbox.fs.read_bytes(
                source, max_response_bytes=1024**2
            )

    async def list_files(self, env_id: str) -> list[str]:
        fs = self._environment(env_id).sandbox.fs
        async with _deadline(15):
            entries = await fs.list(ROOT, depth=32)
            if entries.next_cursor or any(item.mode.startswith("l") for item in entries.items):
                raise ProviderError("INVALID_FILES", "Unsafe or incomplete file listing.")
            return sorted(
                validate_path(item.path.removeprefix(f"{ROOT}/"))
                for item in entries.items if not item.is_dir
            )

    async def execute(self, env_id: str, argv: list[str], timeout: int = 15) -> CommandResult:
        validate_command(argv, timeout)
        sandbox = self._environment(env_id).sandbox
        async with _deadline(timeout + 10):
            handle = await sandbox.process.start(
                argv=argv, cwd=ROOT, user="nobody", execution_timeout=timeout,
            )
            try:
                result = await handle.wait(timeout=timeout + 2)
                if result.reason == "timed_out":
                    raise ProviderError("TIMEOUT", "The sandbox command timed out.")
            except BaseException:
                with suppress(DaytonaError, TimeoutError):
                    async with asyncio.timeout(3):
                        await handle.kill(signal="KILL")
                raise
            if result.exit_code is None:
                raise ProviderError("COMMAND_FAILED", "Daytona returned no exit code.")
            output = {"stdout": bytearray(), "stderr": bytearray()}
            cursor = None
            remaining = MAX_OUTPUT
            while remaining:
                page = await handle.logs(cursor=cursor, limit=16)
                for frame in page.items:
                    if frame.channel in output:
                        data = frame.data.encode()[:remaining]
                        output[frame.channel].extend(data)
                        remaining -= len(data)
                if page.eof or page.next_cursor == cursor:
                    break
                cursor = page.next_cursor
            return CommandResult(
                result.exit_code,
                output["stdout"].decode(errors="replace"),
                output["stderr"].decode(errors="replace"),
            )

    async def get_preview(self, env_id: str, port: int = 8000) -> Preview:
        if port != 8000:
            raise ProviderError("INVALID_PORT", "Static previews use port 8000.")
        env = self._environment(env_id)
        sandbox = env.sandbox
        async with env.preview_lock, _deadline(20):
            if env.preview_port is None:
                if await sandbox.ports.is_in_use(port):
                    raise ProviderError("PREVIEW_FAILED", "Preview port is already occupied.")
                handle = await sandbox.process.start(
                    argv=["python3", "-I", "-m", "http.server", str(port)],
                    cwd=ROOT, user="nobody", execution_timeout=600,
                )
                while not await sandbox.ports.is_in_use(port):
                    if (await handle.get()).state == "terminal":
                        raise ProviderError("PREVIEW_FAILED", "Static server exited.")
                    await asyncio.sleep(0.2)
                if (await handle.get()).state != "running":
                    raise ProviderError("PREVIEW_FAILED", "Static server failed to start.")
                env.preview_port = port
            elif not await sandbox.ports.is_in_use(port):
                env.preview_port = None
                raise ProviderError("PREVIEW_FAILED", "Static server stopped.", retryable=True)
            link = await sandbox.ports.signed_preview_link(port, expires_in_seconds=300)
            return Preview(url=link.url, expires_at=link.expires_at, port=port)

    async def cleanup(self, env_id: str) -> None:
        env = self._environments.get(env_id)
        if env is None:
            return
        async with _deadline(20):
            with suppress(DaytonaNotFoundError, DaytonaGoneError):
                await env.sandbox.delete(timeout=15)
            self._environments.pop(env_id, None)
            await env.client.close()
