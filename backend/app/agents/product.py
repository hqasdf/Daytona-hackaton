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
        "Design a finished browser application that solves the founder's problem locally. "
        "Treat research as hypotheses. Preserve the requested name, audience and constraints. "
        "Plan 3-5 connected features and matching user stories. Take users through input, "
        "decision, useful result and revision. Include one high-value computation specific "
        "to this domain, such as a constraint solver, live comparison or scenario planner. "
        "Explain its inputs, algorithm, edge cases and visible output. Respect explicit limits. "
        "Give 4-6 testable acceptance criteria with concrete inputs and observable outcomes. "
        "Art direct a unique first screen. Specify palette, typography, a bespoke illustrated "
        "or data-driven focal point and the exact layout at desktop and phone widths. "
        "Make the core task immediately available. Use labelled sample data "
        "and local interactions. Exclude APIs, authentication, payments and external assets."
    )
