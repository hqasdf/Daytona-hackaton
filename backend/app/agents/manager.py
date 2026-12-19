"""Convert a founder's idea into a scoped plan for the other agents."""

from .base import Agent, Contract, Items, Text


class ManagerInput(Contract):
    idea: Text


class Plan(Contract):
    idea: Text
    objective: Text
    constraints: Items
    assumptions: Items
    steps: Items
    deliverables: Items


class ManagerAgent(Agent[ManagerInput, Plan]):
    role = "manager"
    input_type = ManagerInput
    output_type = Plan
    instructions = """
    Plan a small, testable startup prototype around the founder's idea. Preserve
    the original idea and specify the target user and observable outcome in the
    objective. Include stated constraints and the static HTML/CSS/JavaScript
    prototype limit. Put inferences in assumptions. Assign ordered steps to
    Research, Product, Developer and QA, each with a concrete action. Identify
    deliverables that QA can check. Keep entries to one short sentence each.
    """

    def finalize(self, data: ManagerInput, output: Plan) -> Plan:
        # Downstream agents need the founder's wording even when Qwen paraphrases it.
        return output.model_copy(update={"idea": data.idea})
