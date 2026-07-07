"""COST-05 boundary tests for /api/classify-commits.

Covers the two agent-boundary guards added in Phase 21 Plan 03:
  1. SHA reconciliation — a response whose SHAs don't match the request is 422.
  2. Input caps — an over-cap batch (>20 commits) is rejected 422 before the LLM.

The Claude CLI is mocked (monkeypatched `main._call_claude`) so no real model
is ever invoked, and the global agent-token dependency is overridden so tests
don't need PYTHON_AGENT_TOKEN set.
"""
import json

import pytest
from fastapi.testclient import TestClient

import main
from main import app


@pytest.fixture(autouse=True)
def _bypass_auth():
    # Phase 20 added a global X-Agent-Token dependency; bypass it in tests.
    app.dependency_overrides[main.require_agent_token] = lambda: None
    yield
    app.dependency_overrides.clear()


client = TestClient(app)


def _commit(sha: str, message: str = "fix: patch a bug") -> dict:
    return {
        "sha": sha,
        "message": message,
        "diffSummary": {
            "files": [
                {"filename": "src/a.py", "additions": 3, "deletions": 1, "status": "modified"}
            ]
        },
    }


def _mock_claude(return_json: str):
    async def _fake(prompt: str, model: str = "claude-haiku-4-5-20251001") -> str:
        return return_json

    return _fake


def test_mismatched_sha_response_returns_422(monkeypatch):
    """LLM drops one requested SHA and fabricates an unrequested one → 422."""
    sha_a = "a" * 40
    sha_b = "b" * 40
    bad = json.dumps(
        {
            "results": [
                {"sha": "f" * 40, "type": "fix", "domains": [], "explanation": None},
                {"sha": sha_a, "type": "fix", "domains": [], "explanation": None},
            ]
        }
    )
    monkeypatch.setattr(main, "_call_claude", _mock_claude(bad))

    resp = client.post(
        "/api/classify-commits",
        json={"commits": [_commit(sha_a), _commit(sha_b)], "includeExplanation": False},
    )

    assert resp.status_code == 422
    assert "mismatch" in resp.json()["detail"].lower()


def test_over_cap_batch_returns_422(monkeypatch):
    """A 21-commit batch exceeds the max_length=20 cap → 422 before the LLM."""
    # If validation ever lets this through, the mock raises to fail loudly.
    async def _explode(prompt: str, model: str = "claude-haiku-4-5-20251001") -> str:
        raise AssertionError("LLM must not be called for an over-cap batch")

    monkeypatch.setattr(main, "_call_claude", _explode)

    commits = [_commit(f"{i:040d}") for i in range(21)]
    resp = client.post(
        "/api/classify-commits",
        json={"commits": commits, "includeExplanation": False},
    )

    assert resp.status_code == 422


def test_over_long_message_returns_422(monkeypatch):
    """A commit message over the field cap is rejected 422 before the LLM."""
    async def _explode(prompt: str, model: str = "claude-haiku-4-5-20251001") -> str:
        raise AssertionError("LLM must not be called for an over-long field")

    monkeypatch.setattr(main, "_call_claude", _explode)

    commit = _commit("a" * 40, message="x" * 10_001)  # > MAX_MESSAGE_LEN (10_000)
    resp = client.post(
        "/api/classify-commits",
        json={"commits": [commit], "includeExplanation": False},
    )

    assert resp.status_code == 422


def test_matching_shas_pass_reconciliation(monkeypatch):
    """Reconciliation must NOT over-reject: exact SHA match → 200."""
    sha_a = "a" * 40
    good = json.dumps(
        {"results": [{"sha": sha_a, "type": "fix", "domains": ["db"], "explanation": None}]}
    )
    monkeypatch.setattr(main, "_call_claude", _mock_claude(good))

    resp = client.post(
        "/api/classify-commits",
        json={"commits": [_commit(sha_a)], "includeExplanation": False},
    )

    assert resp.status_code == 200
    body = resp.json()
    assert {r["sha"] for r in body["results"]} == {sha_a}
