import pytest
from pydantic import ValidationError

from app.agents.qa import Check, QAAgent, QAInput, QAReport
from app.core.config import Settings
from app.providers.qwen import QwenProvider


def evaluate(*checks: Check) -> QAReport:
    data = QAInput(acceptance_criteria=["Filter prices"], checks=list(checks))
    agent = QAAgent(QwenProvider(Settings()))
    return agent.finalize(data, QAReport(summary="Review evidence.", repair_instructions=[]))


def test_http_alone_cannot_verify_features():
    check = Check(name="Preview", kind="http", passed=True, evidence="HTTP 200")
    report = evaluate(check)
    assert report.verdict == "partial"
    assert report.unverified_criteria == ["Filter prices"]
    assert report.checks == [check]
    assert not report.repair_instructions


def test_mixed_results_for_one_criterion_require_repair():
    passed = Check(name="Below limit", kind="functional", criterion="Filter prices",
                   passed=True, evidence="S$4 meal shown")
    failed = Check(name="Above limit", kind="functional", criterion="Filter prices",
                   passed=False, evidence="S$7 meal still shown under S$5 cap")
    assert evaluate(passed).verdict == "passed"
    report = evaluate(passed, failed)
    assert report.verdict == "failed"
    assert report.failed_checks == ["Above limit"]
    assert report.unverified_criteria == ["Filter prices"]
    assert report.repair_instructions


def test_only_interpretation_is_requested_from_model():
    assert set(QAReport.model_json_schema()["properties"]) == {"summary", "repair_instructions"}


def test_reject_missing_or_misattributed_evidence():
    with pytest.raises(ValidationError):
        evaluate()
    with pytest.raises(ValidationError):
        Check(name="Preview", passed=True, evidence=" ")
    with pytest.raises(ValidationError):
        evaluate(Check(name="Preview", kind="http", passed=True, evidence="200",
                       criterion="Filter prices"))
    with pytest.raises(ValidationError):
        evaluate(Check(name="Sort", kind="functional", passed=True, evidence="Sorted",
                       criterion="Sort by name"))
