"""Run with RUN_LIVE_AGENTS=1. Uses paid model calls and a temporary sandbox."""

import asyncio
import os
from uuid import uuid4

import httpx2
import pytest

from app.agents.developer import DeveloperAgent, DeveloperInput
from app.agents.manager import ManagerAgent, ManagerInput
from app.agents.product import ProductAgent, ProductInput
from app.agents.qa import Check, QAAgent, QAInput
from app.agents.research import ResearchAgent, ResearchInput
from app.core.config import load_settings
from app.providers.factory import execution_provider, llm_provider


async def generate(agent, data):
    result = await agent.run(data)
    assert result.provider == "qwen" and result.mode == "live"
    print(agent.role, result.model, result.usage.get("total_tokens"), flush=True)
    return result.content


async def check_preview(executor, files):
    env_id = await executor.create_environment(str(uuid4()))
    try:
        await executor.write_files(env_id, files)
        names = await executor.list_files(env_id)
        assert sorted(names) == sorted(files)
        for name, content in files.items():
            assert await executor.read_file(env_id, name) == content
        preview = await executor.get_preview(env_id)
        async with httpx2.AsyncClient(timeout=6, follow_redirects=True) as client:
            for _ in range(6):
                try:
                    response = await client.get(preview.url)
                    if response.status_code == 200 and response.content == files["index.html"]:
                        break
                except httpx2.HTTPError:
                    pass
                await asyncio.sleep(0.5)
            else:
                pytest.fail("Sandbox preview did not serve the generated page.")
        return [
            Check(name="source", kind="source", passed=True,
                  evidence=f"Read back all {len(files)} files byte-for-byte from {executor.provider}."),
            Check(name="preview", kind="http", passed=True,
                  evidence=f"HTTP {response.status_code}, {len(response.content)} bytes matched index.html."),
        ]
    finally:
        await executor.cleanup(env_id)


async def exercise_roles():
    settings = load_settings()
    model = llm_provider(settings)
    idea = ManagerInput(idea=(
        "CampusBites helps NUS students find affordable campus meals. Show labelled sample "
        "listings in Singapore dollars. Let students search by dish and filter by maximum price."
    ))
    plan = await generate(ManagerAgent(model), idea)
    assert plan.idea == idea.idea
    print(plan.objective, flush=True)
    research = await generate(ResearchAgent(model), ResearchInput(plan=plan))
    assert research.evidence_status == "unverified_hypotheses"
    print(research.pain_points[0], flush=True)
    spec = await generate(ProductAgent(model), ProductInput(plan=plan, research=research))
    print(spec.acceptance_criteria, flush=True)
    source = await generate(DeveloperAgent(model), DeveloperInput(spec=spec))
    files = source.as_files()
    print({path: len(content) for path, content in files.items()}, flush=True)
    checks = await check_preview(execution_provider(settings), files)
    print([check.evidence for check in checks], flush=True)
    qa = await generate(QAAgent(model), QAInput(acceptance_criteria=spec.acceptance_criteria, checks=checks))
    assert qa.verdict == "partial"
    assert qa.unverified_criteria == spec.acceptance_criteria
    assert qa.checks == checks
    print(qa.verdict, qa.summary, flush=True)


@pytest.mark.skipif(os.getenv("RUN_LIVE_AGENTS") != "1", reason="Requires Qwen and live sandbox")
def test_live_agents():
    asyncio.run(exercise_roles())
