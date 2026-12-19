import pytest
from pydantic import ValidationError

from app.agents.manager import ManagerAgent, ManagerInput, Plan
from app.agents.research import ResearchInput, ResearchReport
from app.core.config import Settings
from app.providers.qwen import QwenProvider


def test_plan_keeps_founder_wording_for_research():
    data = ManagerInput(idea="Help NUS students find lunch for less than S$5.")
    plan = Plan(
        idea="Find meals.",
        objective="Find an affordable meal on campus.",
        constraints=["Static web app"],
        assumptions=["Students have phones."],
        steps=["Identify buyers."],
        deliverables=["Menu with price filter"],
    )
    manager = ManagerAgent(QwenProvider(Settings()))
    brief = ResearchInput(plan=manager.finalize(data, plan))
    assert brief.plan.idea == data.idea
    assert plan.idea == "Find meals."


@pytest.mark.parametrize("idea", [" ", "a" * 1001])
def test_idea_bounds(idea):
    with pytest.raises(ValidationError):
        ManagerInput(idea=idea)


def test_research_provenance_and_shape():
    fields = {
        "customer_segments": ["Students"],
        "pain_points": ["Short lunch breaks"],
        "competitor_hypotheses": ["Canteen menus"],
        "differentiation": ["Compare prices before visiting."],
        "revenue_hypotheses": ["Vendor listings"],
        "validation_steps": ["Interview students about recent meals."],
    }
    assert ResearchReport(**fields).model_dump()["evidence_status"] == "unverified_hypotheses"
    for invalid in (
        {"evidence_status": "verified"},
        {"sources": ["Unverified study"]},
        {"pain_points": ["Reported by https://example.org"]},
        {"customer_segments": ["Students [1]"]},
        {"validation_steps": []},
    ):
        with pytest.raises(ValidationError):
            ResearchReport.model_validate(fields | invalid)
