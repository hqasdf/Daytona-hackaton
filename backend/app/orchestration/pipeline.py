"""One sequential, live StartupOS run. The worker owns run-level transitions."""

import asyncio
import json
from io import BytesIO
from zipfile import ZIP_DEFLATED, ZipFile

import httpx2

from app.agents.base import Agent, Contract
from app.agents.developer import DeveloperAgent, DeveloperInput
from app.agents.manager import ManagerAgent, ManagerInput
from app.agents.product import ProductAgent, ProductInput
from app.agents.qa import Check, QAAgent, QAInput
from app.agents.research import ResearchAgent, ResearchInput, ResearchReport
from app.core.config import Settings
from app.persistence import Store
from app.providers.errors import ProviderError
from app.providers.execution import ExecutionProvider
from app.providers.factory import execution_provider, llm_provider
from app.providers.qwen import LLMResult
from .previews import Previews


def _archive(files: dict[str, bytes]) -> bytes:
    buffer = BytesIO()
    with ZipFile(buffer, "w", compression=ZIP_DEFLATED) as archive:
        for path, content in files.items():
            archive.writestr(path, content)
    return buffer.getvalue()


async def _check_http(url: str, expected: bytes) -> Check:
    # The preview may still be starting. Never persist a signed URL or response body.
    async with httpx2.AsyncClient(timeout=6, follow_redirects=True, trust_env=False) as client:
        for attempt in range(6):
            if attempt:
                await asyncio.sleep(0.5)
            try:
                async with asyncio.timeout(8), client.stream("GET", url) as response:
                    evidence = f"Preview returned HTTP {response.status_code}."
                    if response.status_code != 200:
                        continue
                    body = bytearray()
                    async for chunk in response.aiter_bytes():
                        body.extend(chunk)
                        if len(body) > len(expected):
                            break
                    if body == expected:
                        return Check(
                            name="preview", kind="http", passed=True,
                            evidence=f"HTTP 200. All {len(body)} bytes matched index.html.",
                        )
                    evidence = "HTTP 200. Response differed from index.html."
            except (TimeoutError, httpx2.HTTPError):
                evidence = "Could not retrieve the sandbox preview."
    return Check(name="preview", kind="http", passed=False, evidence=evidence)


async def _verify(
    store: Store, rid: str, executor: ExecutionProvider, files: dict[str, bytes], previews: Previews
) -> list[Check]:
    env_id = await executor.create_environment(rid)
    retained = False

    async def cleanup() -> None:
        try:
            await executor.cleanup(env_id)
        except Exception:
            store.sandbox(rid, executor.provider, env_id, "cleanup_failed")
            raise
        store.sandbox(rid, executor.provider, env_id, "cleaned")

    try:
        store.sandbox(rid, executor.provider, env_id, "active")
        await executor.write_files(env_id, files)
        matches = sorted(await executor.list_files(env_id)) == sorted(files)
        if matches:
            for name, content in files.items():
                if await executor.read_file(env_id, name) != content:
                    matches = False
                    break
        evidence = (
            f"All {len(files)} files matched the archive byte-for-byte on {executor.provider}."
            if matches else "Sandbox files differed from the archive. Preview withheld."
        )
        checks = [Check(name="source", kind="source", passed=matches, evidence=evidence)]
        if matches:
            preview = await executor.get_preview(env_id)
            checks.append(await _check_http(preview.url, files["index.html"]))
        store.checks(rid, [check.model_dump() for check in checks])
        if matches and checks[-1].passed:
            previews.publish(rid, executor, env_id, preview)
            retained = True
        return checks
    finally:
        # Cancellation during deletion must not leave a background cleanup racing run.finish.
        if not retained:
            deletion = asyncio.create_task(cleanup())
            try:
                await asyncio.shield(deletion)
            except asyncio.CancelledError:
                await deletion
                raise


def _business_strategy(report: ResearchReport) -> bytes:
    recommendations = {
        "evidence_status": report.evidence_status,
        "customer_segments": report.customer_segments,
        "differentiation": report.differentiation,
        "monetisation_hypotheses": report.revenue_hypotheses,
        "validation_suggestions": report.validation_steps,
    }
    return json.dumps(recommendations, ensure_ascii=False, indent=2).encode()


async def run_pipeline(store: Store, settings: Settings, run: dict, idea: str, previews: Previews) -> None:
    rid = run["id"]
    model = llm_provider(settings)

    async def generate[I: Contract, O: Contract](
        agent: Agent[I, O], data: I, message: str
    ) -> tuple[LLMResult[O], int]:
        store.task(rid, agent.role, "running", 1, message)
        try:
            return await agent.run(data), 1
        except ProviderError as exc:
            if not exc.retryable:
                raise
            store.task(rid, agent.role, "retrying", 1, exc.message)
        await asyncio.sleep(1)
        store.task(rid, agent.role, "running", 2, message)
        return await agent.run(data), 2

    def save_report(kind: str, result: LLMResult) -> None:
        store.artifact(
            rid, kind, f"{kind}.json", "application/json",
            result.content.model_dump_json(indent=2).encode(), result.provider,
        )

    plan, attempt = await generate(ManagerAgent(model), ManagerInput(idea=idea), "Planning the prototype")
    store.task(rid, "manager", "succeeded", attempt, "Execution plan prepared")

    research, attempt = await generate(
        ResearchAgent(model), ResearchInput(plan=plan.content), "Developing market hypotheses"
    )
    save_report("research_report", research)
    store.artifact(
        rid, "business_strategy", "business_strategy.json", "application/json",
        _business_strategy(research.content), research.provider,
    )
    store.task(rid, "research", "succeeded", attempt, "Unverified market and business hypotheses saved")

    product, attempt = await generate(
        ProductAgent(model), ProductInput(plan=plan.content, research=research.content),
        "Defining features and acceptance criteria",
    )
    save_report("product_requirements", product)
    store.task(rid, "product", "succeeded", attempt, "Product requirements saved")

    source, attempt = await generate(
        DeveloperAgent(model), DeveloperInput(spec=product.content), "Generating prototype files"
    )
    files = source.content.as_files()
    store.artifact(rid, "source_archive", "source.zip", "application/zip", _archive(files), source.provider)
    checks = await _verify(store, rid, execution_provider(settings), files, previews)
    store.task(rid, "developer", "succeeded", attempt, "Source archived and sandbox checks recorded")

    report, attempt = await generate(
        QAAgent(model), QAInput(acceptance_criteria=product.content.acceptance_criteria, checks=checks),
        "Reviewing sandbox evidence",
    )
    save_report("qa_report", report)
    if report.content.verdict == "failed":
        raise ProviderError("VERIFICATION_FAILED", "Sandbox checks failed. Review the QA report.")
    store.task(rid, "qa", "succeeded", attempt, "QA report saved with partial functional coverage")
