import os

# Ensure the shared-secret dependency in main.py (require_agent_token) has a
# deterministic token before ANY test module imports `main`, regardless of
# pytest's file collection order. The dependency reads PYTHON_AGENT_TOKEN at
# import time, so this must run before other test files' `from main import app`.
os.environ.setdefault("PYTHON_AGENT_TOKEN", "testtoken")
