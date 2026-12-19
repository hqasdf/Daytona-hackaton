import pytest

from app.core.config import Settings
from app.providers.errors import ProviderError
from app.providers.execution import validate_command, validate_files, validate_path
from app.providers.factory import execution_provider, llm_provider
from app.providers.qwen import QwenProvider


def test_live_defaults():
    assert isinstance(llm_provider(Settings()), QwenProvider)
    assert execution_provider(Settings()).provider == "docker"


@pytest.mark.parametrize("factory", [execution_provider, llm_provider])
def test_legacy_settings_do_not_simulate_work(factory):
    with pytest.raises(ProviderError) as error:
        factory(Settings(execution_provider="mock", llm_provider="mock"))
    assert error.value.code == "PROVIDER_DISABLED"


@pytest.mark.parametrize("path", [
    "../secret", "/root", "a//b", "a/./b", "C:/x", "a\\b", "-x", "a/..", "", "a" * 241,
])
def test_invalid_paths(path):
    with pytest.raises(ProviderError):
        validate_path(path)


def test_upload_limits():
    validate_files({"index.html": b"", "assets/main.css": b""})
    chunk = bytes(1024**2)
    for files in [
        {"a": chunk + b"x"}, {"a": b"", "a/b": b""},
        {str(i): chunk for i in range(5)}, {str(i): b"" for i in range(129)},
    ]:
        with pytest.raises(ProviderError):
            validate_files(files)


def test_command_limits():
    validate_command(["node", "--check", "app.js"], 15)
    for argv, timeout in [([], 1), (["node"], 61), (["a\x00"], 1), (["x" * 8193], 1)]:
        with pytest.raises(ProviderError):
            validate_command(argv, timeout)
