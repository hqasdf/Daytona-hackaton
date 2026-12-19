from app.core.config import Settings

from .errors import ProviderError
from .execution import ExecutionProvider
from .qwen import LLMProvider, QwenProvider


def llm_provider(settings: Settings) -> LLMProvider:
    if settings.llm_provider == "qwen":
        return QwenProvider(settings)
    raise ProviderError("PROVIDER_DISABLED", "Set LLM_PROVIDER=qwen to enable generation.")


def execution_provider(settings: Settings) -> ExecutionProvider:
    if settings.execution_provider == "docker":
        from .docker import DockerProvider

        return DockerProvider()
    if settings.execution_provider == "daytona":
        if str(settings.daytona_api_url).rstrip("/") == "https://app.daytona.io/api":
            from .daytona_v0 import DaytonaV0Provider

            return DaytonaV0Provider(settings)
        from .daytona import DaytonaProvider

        return DaytonaProvider(settings)
    raise ProviderError("PROVIDER_DISABLED", "Set EXECUTION_PROVIDER to docker or daytona.")
