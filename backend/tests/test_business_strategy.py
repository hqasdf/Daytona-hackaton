import json

from app.agents.research import ResearchReport
from app.orchestration.pipeline import _business_strategy


def test_strategy_download_maps_research_to_unverified_recommendations():
    report = ResearchReport(
        customer_segments=["Students with a fixed lunch budget"],
        pain_points=["Unclear menu prices"],
        competitor_hypotheses=["Campus dining directories"],
        differentiation=["Show the total meal price before ordering"],
        revenue_hypotheses=["Test a vendor subscription"],
        validation_steps=["Ask stall owners to trial the listing service"],
    )
    assert json.loads(_business_strategy(report)) == {
        "evidence_status": "unverified_hypotheses",
        "customer_segments": report.customer_segments,
        "differentiation": report.differentiation,
        "monetisation_hypotheses": report.revenue_hypotheses,
        "validation_suggestions": report.validation_steps,
    }
