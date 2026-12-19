import os

# The global dependency reads PYTHON_AGENT_TOKEN at import time — set it BEFORE
# importing main so the app is constructed with a known token.
os.environ["PYTHON_AGENT_TOKEN"] = "testtoken"

from fastapi.testclient import TestClient

# Mirror the import style used by python-agent/main.py (flat imports, not packaged)
try:
    from python_agent.main import app
except ImportError:
    from main import app

client = TestClient(app)

HEADERS = {"X-Agent-Token": "testtoken"}


def test_missing_header_returns_401():
    r = client.post("/api/classify-commits", json={"commits": [], "includeExplanation": False})
    assert r.status_code == 401


def test_wrong_header_returns_401():
    r = client.post(
        "/api/classify-commits",
        json={"commits": [], "includeExplanation": False},
        headers={"X-Agent-Token": "wrong"},
    )
    assert r.status_code == 401


def test_valid_header_allows_request():
    # An empty body fails validation, after the token was accepted. No CLI is spawned.
    r = client.post("/api/classify-commits", json={}, headers=HEADERS)
    assert r.status_code != 401
    assert r.status_code != 503


def test_sign_in_endpoints_are_gone():
    # RepoVault shows the command that signs each CLI in; the agent signs nothing in (#72).
    for path in ["/api/auth/login", "/api/auth/credentials", "/api/auth/callback"]:
        r = client.post(path, json={}, headers=HEADERS)
        assert r.status_code == 404


def test_classify_commits_gated_without_header():
    r = client.post("/api/classify-commits", json={"commits": [], "includeExplanation": False})
    assert r.status_code == 401
