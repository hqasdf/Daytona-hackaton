import re
from dataclasses import dataclass
from datetime import datetime
from typing import Protocol

from .errors import ProviderError


@dataclass(frozen=True)
class CommandResult:
    exit_code: int
    stdout: str
    stderr: str


@dataclass(frozen=True)
class Preview:
    url: str
    expires_at: datetime
    port: int


class ExecutionProvider(Protocol):
    provider: str
    mode: str

    async def create_environment(self, run_id: str) -> str: ...
    async def write_files(self, env_id: str, files: dict[str, bytes]) -> None: ...
    async def read_file(self, env_id: str, path: str) -> bytes: ...
    async def list_files(self, env_id: str) -> list[str]: ...
    async def execute(
        self, env_id: str, argv: list[str], timeout: int = 15
    ) -> CommandResult: ...
    async def get_preview(self, env_id: str, port: int = 8000) -> Preview: ...
    async def cleanup(self, env_id: str) -> None: ...


def validate_path(path: str) -> str:
    if not isinstance(path, str) or len(path) > 240 or any(
        part in {".", ".."} or not re.fullmatch(r"[A-Za-z0-9_.][A-Za-z0-9_.-]*", part)
        for part in path.split("/")
    ):
        raise ProviderError("INVALID_PATH", "Expected a safe relative file path.")
    return path


def validate_files(files: dict[str, bytes]) -> None:
    if not isinstance(files, dict) or not 1 <= len(files) <= 128:
        raise ProviderError("INVALID_FILES", "Expected between 1 and 128 files.")
    size = 0
    for path, data in files.items():
        parts = validate_path(path).split("/")
        if any("/".join(parts[:i]) in files for i in range(1, len(parts))):
            raise ProviderError("INVALID_FILES", "A file cannot also be a directory.")
        if not isinstance(data, bytes) or len(data) > 1024**2:
            raise ProviderError("INVALID_FILES", "Expected at most 1 MiB per file.")
        size += len(data)
    if size > 4 * 1024**2:
        raise ProviderError("INVALID_FILES", "The upload exceeds 4 MiB.")


def validate_command(argv: list[str], timeout: int) -> None:
    # Only backend callers choose commands. Generated content is supplied as files.
    if (
        type(timeout) is not int or not 1 <= timeout <= 60
        or not isinstance(argv, list) or not 1 <= len(argv) <= 64
        or any(not isinstance(arg, str) or "\x00" in arg for arg in argv)
        or not argv[0].strip()
        or sum(len(arg.encode("utf-8", errors="surrogatepass")) for arg in argv) > 8192
    ):
        raise ProviderError("INVALID_COMMAND", "Invalid arguments or execution timeout.")
