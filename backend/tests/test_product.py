import asyncio

import pytest
from pydantic import ValidationError

from app.agents.manager import ManagerInput
from app.agents.product import ProductAgent, ProductSpec
from app.core.config import Settings
from app.providers.factory import llm_provider


def test_product_rejects_unusable_requirements():
    fields = dict(
        name="CampusBites", goal="Find a meal", features=["Filter meals"],
        user_stories=["As a student I can set my budget."],
        acceptance_criteria=["S$4 excludes a S$5 meal."],
        design_direction="Mobile first",
    )
    for key, invalid in [
        ("acceptance_criteria", []), ("features", [" "]), ("user_stories", [1]),
        ("design_direction", ""), ("name", "  "), ("command", "start"),
    ]:
        with pytest.raises(ValidationError):
            ProductSpec.model_validate({**fields, key: invalid})


def test_wrong_role_input_rejected_before_generation():
    agent = ProductAgent(llm_provider(Settings()))
    with pytest.raises(TypeError, match="ProductInput"):
        asyncio.run(agent.run(ManagerInput(idea="CampusBites")))
