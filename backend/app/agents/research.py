"""Generate market hypotheses and a validation plan from a manager's brief."""

import re
from typing import Literal

from pydantic import field_validator

from .base import Agent, Contract, Items
from .manager import Plan


class ResearchInput(Contract):
    plan: Plan


class ResearchReport(Contract):
    evidence_status: Literal["unverified_hypotheses"] = "unverified_hypotheses"
    customer_segments: Items
    pain_points: Items
    competitor_hypotheses: Items
    differentiation: Items
    revenue_hypotheses: Items
    validation_steps: Items

    @field_validator(
        "customer_segments", "pain_points", "competitor_hypotheses",
        "differentiation", "revenue_hypotheses", "validation_steps",
    )
    @classmethod
    def reject_citations(cls, items: list[str]) -> list[str]:
        for item in items:
            if re.search(r"https?://|www\.|\[\d+\]|\bdoi:", item, re.IGNORECASE):
                raise ValueError("Market hypotheses cannot include unverified citations.")
        return items


class ResearchAgent(Agent[ResearchInput, ResearchReport]):
    role = "research"
    input_type = ResearchInput
    output_type = ResearchReport
    instructions = """
    Analyze the plan as a market researcher. All findings are unverified
    hypotheses. You have no external sources. Omit citations, links, invented
    statistics, quotes, claims of observed demand or completed research.
    Identify likely early adopters and concrete pain points, possible competing
    products or substitutes, and a differentiator the prototype can demonstrate.
    Propose who might pay, how pricing might work, and how the business could
    reach users. Suggest practical validation experiments and what would refute
    the assumptions. Give one to three concise entries per list.
    """
