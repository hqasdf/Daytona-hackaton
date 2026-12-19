from .base import Agent, Contract, Items, Text
from .manager import Plan
from .research import ResearchReport


class ProductInput(Contract):
    plan: Plan
    research: ResearchReport


class ProductSpec(Contract):
    name: Text
    goal: Text
    features: Items
    user_stories: Items
    acceptance_criteria: Items
    design_direction: Text


class ProductAgent(Agent[ProductInput, ProductSpec]):
    role = "product"
    input_type = ProductInput
    output_type = ProductSpec
    instructions = (
        "Turn the founder's original idea into an achievable static HTML/CSS/JS prototype. "
        "Treat research as hypotheses. Preserve the requested name, audience and constraints. "
        "Give 2-4 features in descending priority, matching user stories and 2-4 testable "
        "acceptance criteria with concrete inputs and observable outcomes. Describe layout, "
        "visual hierarchy and accessibility for phone and desktop. Use labelled sample data "
        "and local interactions. Exclude APIs, authentication, payments and external assets."
    )
