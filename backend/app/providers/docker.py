"""Local, network-isolated Docker execution with a loopback-only static preview."""

import asyncio
import json
import mimetypes
import shutil
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from urllib.parse import unquote, urlsplit
from uuid import uuid4

from .errors import ProviderError
from .execution import CommandResult, Preview, validate_command, validate_files, validate_path

_TTL = 600
_OUTPUT = 64 * 1024
_FILE_LIMIT = 1024 * 1024

# This helper runs only inside the container. Open each component relative to a
# directory descriptor so a renamed directory or symlink cannot redirect a copy.
_FILES = """
import json, os, stat, sys

mode, *args = sys.argv[1:]
if mode == 'list':
    paths = []
    for root, dirs, files in os.walk('.', followlinks=False):
        for name in files:
            path = os.path.join(root, name)
            if stat.S_ISREG(os.lstat(path).st_mode):
                paths.append(os.path.relpath(path))
                if len(paths) > 128:
                    sys.exit(2)
    print(json.dumps(sorted(paths)))
else:
    *parents, name = args[0].split('/')
    directory = os.open('.', os.O_DIRECTORY)
    for part in parents:
        if mode == 'write':
            try:
                os.mkdir(part, dir_fd=directory)
            except FileExistsError:
                pass
        directory = os.open(part, os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=directory)
    flags = os.O_NOFOLLOW | os.O_NONBLOCK
    flags |= os.O_RDONLY if mode == 'read' else os.O_WRONLY | os.O_CREAT
    fd = os.open(name, flags, 0o600, dir_fd=directory)
    info = os.fstat(fd)
    if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
        sys.exit(2)
    if mode == 'read':
        sys.stdout.buffer.write(os.fdopen(fd, 'rb').read(1048577))
    else:
        os.ftruncate(fd, 0)
        with os.fdopen(fd, 'wb') as output:
            output.write(sys.stdin.buffer.read())
"""


@dataclass
class _Environment:
    expires_at: datetime
    timer: asyncio.TimerHandle
    server: asyncio.Server | None = None


async def _drain(stream: asyncio.StreamReader, limit: int) -> bytes:
    output = bytearray()
    while chunk := await stream.read(16384):
        output.extend(chunk[:limit - len(output)])
    return bytes(output)


async def _docker(*args: str, data: bytes = b"", timeout: int = 15, limit: int = _OUTPUT):
    executable = shutil.which("docker")
    if not executable:
        raise ProviderError("PROVIDER_UNAVAILABLE", "Install Docker Desktop to run containers.")
    try:
        proc = await asyncio.create_subprocess_exec(
            executable, *args, stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE,
        )
        try:
            async with asyncio.timeout(timeout):
                proc.stdin.write(data)
                proc.stdin.close()
                stdout, stderr, code = await asyncio.gather(
                    _drain(proc.stdout, limit), _drain(proc.stderr, _OUTPUT), proc.wait()
                )
                return code, stdout, stderr
        finally:
            if proc.returncode is None:
                try:
                    proc.kill()
                except ProcessLookupError:
                    pass
                await asyncio.gather(
                    _drain(proc.stdout, 0), _drain(proc.stderr, 0), proc.wait()
                )
    except TimeoutError:
        raise ProviderError("TIMEOUT", "Docker command timed out.", retryable=True) from None
    except OSError:
        raise ProviderError("PROVIDER_UNAVAILABLE", "Docker CLI unavailable.") from None


class DockerProvider:
    provider = "docker"
    mode = "live"

    def __init__(self):
        self._environments: dict[str, _Environment] = {}
        self._preview_slots = asyncio.Semaphore(8)

    def _lookup(self, env_id: str) -> _Environment:
        env = self._environments.get(env_id)
        if not env or env.expires_at <= datetime.now(UTC):
            raise ProviderError("NOT_FOUND", "Unknown or expired Docker environment.")
        return env

    async def create_environment(self, run_id: str) -> str:
        if not shutil.which("docker"):
            raise ProviderError("PROVIDER_UNAVAILABLE", "Install Docker Desktop to run containers.")
        if len(self._environments) >= 4:
            raise ProviderError("RESOURCE_LIMIT", "Docker capacity reached.", retryable=True)
        name = f"startupos-{uuid4().hex}"
        expires = datetime.now(UTC) + timedelta(seconds=_TTL)
        timer = asyncio.get_running_loop().call_later(
            _TTL, lambda: asyncio.create_task(self._expire(name))
        )
        self._environments[name] = _Environment(expires, timer)
        try:
            code, _, _ = await _docker(
                "run", "--detach", "--rm", "--name", name, "--network", "none",
                "--user", "10001:10001", "--read-only", "--cap-drop", "ALL",
                "--security-opt", "no-new-privileges", "--pids-limit", "64",
                "--cpus", "1", "--memory", "256m", "--memory-swap", "256m",
                "--tmpfs", "/work:rw,nosuid,nodev,noexec,size=32m,uid=10001,gid=10001",
                "--workdir", "/work", "--log-driver", "none",
                "python:3.13-alpine", "sleep", str(_TTL), timeout=90,
            )
            if code:
                raise ProviderError("PROVIDER_UNAVAILABLE", "Docker could not start the sandbox.")
            return name
        except (ProviderError, asyncio.CancelledError):
            await self._expire(name)
            timer.cancel()
            self._environments.pop(name, None)
            raise

    async def _expire(self, env_id: str) -> None:
        try:
            await self.cleanup(env_id)
        except ProviderError:
            # Docker's own sleep deadline and --rm also apply when the CLI fails.
            pass

    async def cleanup(self, env_id: str) -> None:
        env = self._environments.get(env_id)
        if env is None:
            return
        if env.server:
            env.server.close()
            await env.server.wait_closed()
        code, _, error = await _docker("rm", "--force", env_id)
        if code and b"No such container" not in error:
            raise ProviderError("CLEANUP_FAILED", "Docker cleanup failed.", retryable=True)
        env.timer.cancel()
        self._environments.pop(env_id, None)

    async def _file(self, env_id: str, action: str, *paths: str, data: bytes = b"") -> bytes:
        self._lookup(env_id)
        code, output, _ = await _docker(
            "exec", "-i", env_id, "python", "-I", "-c", _FILES, action, *paths,
            data=data, limit=_FILE_LIMIT + 1,
        )
        if code or len(output) > _FILE_LIMIT:
            raise ProviderError("FILE_ERROR", "Sandbox file operation failed or exceeded limits.")
        return output

    async def write_files(self, env_id: str, files: dict[str, bytes]) -> None:
        validate_files(files)
        for path, content in files.items():
            await self._file(env_id, "write", path, data=content)

    async def read_file(self, env_id: str, path: str) -> bytes:
        return await self._file(env_id, "read", validate_path(path))

    async def list_files(self, env_id: str) -> list[str]:
        raw = await self._file(env_id, "list")
        return [validate_path(path) for path in json.loads(raw)]

    async def execute(self, env_id: str, argv: list[str], timeout: int = 15) -> CommandResult:
        self._lookup(env_id)
        validate_command(argv, timeout)
        try:
            code, out, err = await _docker("exec", env_id, *argv, timeout=timeout)
        except (ProviderError, asyncio.CancelledError):
            # Killing the local CLI alone leaves the remote exec process running.
            await self._expire(env_id)
            raise
        return CommandResult(exit_code=code, stdout=out.decode(errors="replace"),
                             stderr=err.decode(errors="replace"))

    async def get_preview(self, env_id: str, port: int = 8000) -> Preview:
        env = self._lookup(env_id)
        if port != 8000:
            raise ProviderError("INVALID_REQUEST", "Only the static preview is supported.")
        if not env.server:
            await self.read_file(env_id, "index.html")
            server = await asyncio.start_server(
                lambda reader, writer: self._serve(env_id, reader, writer),
                "127.0.0.1", 0, limit=8192,
            )
            if env.server or env_id not in self._environments:
                server.close()
                self._lookup(env_id)
            else:
                env.server = server
        assigned = env.server.sockets[0].getsockname()[1]
        return Preview(url=f"http://127.0.0.1:{assigned}/", expires_at=env.expires_at,
                       port=assigned)

    async def _serve(self, env_id: str, reader: asyncio.StreamReader,
                     writer: asyncio.StreamWriter) -> None:
        # Only relay static bytes. No container port, host path, or backend API is exposed.
        try:
            async with asyncio.timeout(10), self._preview_slots:
                headers = await reader.readuntil(b"\r\n\r\n")
                lines = headers.decode("ascii").split("\r\n")
                method, target, _ = lines[0].split()
                address, port = writer.get_extra_info("sockname")[:2]
                hosts = [line.lower() for line in lines if line.lower().startswith("host:")]
                if method != "GET" or hosts != [f"host: {address}:{port}"]:
                    raise ValueError
                path = unquote(urlsplit(target).path).removeprefix("/") or "index.html"
                body = await self.read_file(env_id, path)
                mime = mimetypes.guess_type(path)[0] or "application/octet-stream"
                writer.write((
                    "HTTP/1.1 200 OK\r\nConnection: close\r\nCache-Control: no-store\r\n"
                    "X-Content-Type-Options: nosniff\r\n"
                    "Content-Security-Policy: sandbox allow-scripts; default-src 'none'; "
                    f"script-src 'unsafe-inline' http://{address}:{port}; "
                    f"style-src 'unsafe-inline' http://{address}:{port}; "
                    f"img-src data: http://{address}:{port}\r\n"
                    f"Content-Type: {mime}\r\nContent-Length: {len(body)}\r\n\r\n"
                ).encode("ascii") + body)
                await writer.drain()
        except (ProviderError, ValueError, asyncio.LimitOverrunError, asyncio.IncompleteReadError):
            writer.write(b"HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n")
        except (TimeoutError, ConnectionError):
            pass
        finally:
            writer.close()
