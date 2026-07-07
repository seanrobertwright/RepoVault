import pytest
from pydantic import ValidationError
from fastapi.testclient import TestClient

# Mirror the import style used by python-agent/main.py (flat imports, not packaged)
try:
    from python_agent.models import (
        ClassifyRequest, ClassifyResult, ClassifyResponse,
        DiffSummary, DiffFile, CommitInput,
    )
    from python_agent.main import app
except ImportError:
    from models import (
        ClassifyRequest, ClassifyResult, ClassifyResponse,
        DiffSummary, DiffFile, CommitInput,
    )
    from main import app


def test_classify_request_parses():
    req = ClassifyRequest(
        commits=[CommitInput(sha="abc", message="feat: x", diffSummary=DiffSummary(files=[]))],
        includeExplanation=False,
    )
    assert req.commits[0].sha == "abc"
    assert req.includeExplanation is False


def test_classify_result_rejects_bad_type():
    ClassifyResult(sha="abc", type="feat", domains=["ui"])
    with pytest.raises(ValidationError):
        ClassifyResult(sha="abc", type="NOT_A_TYPE", domains=[])


def test_classify_result_rejects_bad_domain():
    with pytest.raises(ValidationError):
        ClassifyResult(sha="abc", type="feat", domains=["not_a_domain"])


def test_empty_response_valid():
    resp = ClassifyResponse(results=[])
    assert resp.model_dump() == {"results": []}


AUTH_HEADERS = {"X-Agent-Token": "testtoken"}


def test_endpoint_rejects_missing_commits():
    client = TestClient(app)
    r = client.post("/api/classify-commits", json={"includeExplanation": False}, headers=AUTH_HEADERS)
    assert r.status_code == 422


def test_endpoint_rejects_malformed_diff_summary():
    client = TestClient(app)
    body = {
        "commits": [{"sha": "x", "message": "m", "diffSummary": {"files": "not-a-list"}}],
        "includeExplanation": False,
    }
    r = client.post("/api/classify-commits", json=body, headers=AUTH_HEADERS)
    assert r.status_code == 422


def test_prompt_contains_determinism_preamble():
    """CLASS-04 regression (Branch B): Claude CLI has no --temperature flag,
    so determinism is enforced in the prompt. The preamble MUST remain present."""
    try:
        from python_agent.main import _build_classifier_prompt
    except ImportError:
        from main import _build_classifier_prompt

    fixture = [CommitInput(
        sha="a" * 40,
        message="chore: test",
        diffSummary=DiffSummary(
            files=[DiffFile(filename="README.md", additions=1, deletions=0, status="modified")],
            truncatedFiles=None,
        ),
    )]
    prompt = _build_classifier_prompt(fixture, include_explanation=False)
    assert "respond deterministically" in prompt, (
        "Determinism preamble missing from _build_classifier_prompt output. "
        "See python-agent/main.py _call_claude Branch B comment."
    )
