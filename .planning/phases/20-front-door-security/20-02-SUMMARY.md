---
phase: 20-front-door-security
plan: 02
subsystem: infra
tags: [fastapi, docker, docker-compose, shared-secret-auth, python-agent]

# Dependency graph
requires:
  - phase: 20-front-door-security (plan 01)
    provides: session-based auth guards on Next.js routes (parallel, no direct code dependency)
provides:
  - Global X-Agent-Token shared-secret dependency gating all 13 python-agent FastAPI routes (including /api/auth/credentials)
  - Four Next.js callers (batch.ts, gemini-cli.ts, cli-status/route.ts, claude-login/route.ts) sending X-Agent-Token
  - Agent port standardized on 8008 everywhere (run.py, .env.example, cli-status default)
  - ttyd-free, --reload-free Dockerfile.agent
  - docker-compose.yml with agent on internal bridge only (no 8008/7681/1024-1999 host publish) and app bound to 127.0.0.1:6809
affects: [21-foundation-correctness, 22-provider-realignment, deployment-remote docs]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "FastAPI global dependency via FastAPI(dependencies=[Depends(...)]) for cross-cutting auth, avoiding per-route edits"
    - "APIKeyHeader + secrets.compare_digest for constant-time shared-secret comparison; fail-closed 503 when secret unset (never fail-open)"

key-files:
  created:
    - python-agent/tests/test_agent_auth.py
    - python-agent/tests/conftest.py
  modified:
    - python-agent/main.py
    - python-agent/run.py
    - python-agent/tests/test_classify_commits.py
    - src/lib/graph/classifier/batch.ts
    - src/lib/ai/providers/gemini-cli.ts
    - src/app/api/ai/cli-status/route.ts
    - src/app/api/settings/claude-login/route.ts
    - .env.example
    - Dockerfile.agent
    - docker-compose.yml

key-decisions:
  - "Global FastAPI dependency (not per-route decorators) gates all agent routes uniformly, including future routes added without remembering to add auth"
  - "PYTHON_AGENT_TOKEN read once at module import time; fail-closed 503 if unset prevents accidentally running an unauthenticated agent in prod"
  - "Added tests/conftest.py to set PYTHON_AGENT_TOKEN before any test module imports main, removing fragility from pytest file-collection order"
  - "Removed ttyd entirely (build stage + runtime process) rather than gating it behind auth — the root shell is the attack surface itself, not just its exposure"
  - "App's host port (6809) bound to 127.0.0.1 alongside the agent's port removal, per HARD-12, since a reverse proxy is the intended internet-facing surface"

patterns-established:
  - "Shared-secret internal-service auth: APIKeyHeader + constant-time compare + fail-closed on missing secret"

requirements-completed: [HARD-06, HARD-07]

duration: ~25min active work (session had one external interruption/gap)
completed: 2026-07-07
---

# Phase 20 Plan 02: Python Agent Shared-Secret Auth + ttyd/Port Hardening Summary

**FastAPI global X-Agent-Token dependency gates all 13 agent routes (fail-closed 503 if unset), four Next.js callers now send the secret, and the prod Docker image drops ttyd + wide port publishing while standardizing the agent on port 8008.**

## Performance

- **Duration:** ~25 min active execution (session included an external interruption/rate-limit gap between Task 1 and Tasks 2-3; git history confirms no lost work)
- **Started:** 2026-07-07T15:51:29Z
- **Completed:** 2026-07-07T18:05:08Z
- **Tasks:** 3/3 completed
- **Files modified:** 12

## Accomplishments
- Every python-agent route (auth/status, auth/login, auth/credentials, auth/callback, codex/gemini/github status+login, gemini/chat, recommendations, classify-commits) now requires a valid `X-Agent-Token` header, verified by TestClient-based pytest
- `POST /api/auth/credentials` — the endpoint capable of writing Claude OAuth credentials to disk — is gated by the same global dependency, no separate bypass path
- All four Next.js server-side callers to the agent send `X-Agent-Token: process.env.PYTHON_AGENT_TOKEN`
- Agent port unified to 8008 across `run.py`, `.env.example`, and the previously-mismatched `cli-status/route.ts` default (was 8010)
- `Dockerfile.agent` no longer builds or runs ttyd (root shell) and no longer runs uvicorn with `--reload` in the prod image
- `docker-compose.yml` no longer publishes 8008/7681/1024-1999 for the agent service (internal bridge only); the app's 6809 port is now bound to `127.0.0.1` only (HARD-12); `PYTHON_AGENT_TOKEN` is wired into both services' environment

## Task Commits

Each task was committed atomically:

1. **Task 1: Add global X-Agent-Token dependency + gate credentials (HARD-06 server)** — `f95aaa2` (feat; commit message references a concurrently-executing 20-01 task — see Deviations)
2. **Task 2: Send X-Agent-Token from all four Next.js callers + wire env (HARD-06 client)** — `e512f7d` (feat)
3. **Task 3: Remove ttyd + wide ports; keep agent internal-only (HARD-07)** — `3de32b1` (feat)

_TDD task 1 followed RED→GREEN: initial `test_agent_auth.py` run showed 4/5 failures against the pre-existing app (no dependency), then passed 5/5 after `require_agent_token` was added to `main.py`._

## Files Created/Modified
- `python-agent/main.py` - `require_agent_token` dependency (APIKeyHeader + `secrets.compare_digest`, fail-closed 503) applied globally via `FastAPI(dependencies=[Depends(require_agent_token)])`
- `python-agent/run.py` - port 8010 → 8008
- `python-agent/tests/test_agent_auth.py` - proves 401 without header, 401 with wrong header, non-401/503 with valid header, gated `/api/auth/credentials` and `/api/classify-commits`
- `python-agent/tests/conftest.py` - sets `PYTHON_AGENT_TOKEN=testtoken` before any test module imports `main`, deterministic regardless of collection order
- `python-agent/tests/test_classify_commits.py` - added `X-Agent-Token` header to the two 422-validation tests so they reach route logic past the new global gate
- `src/lib/graph/classifier/batch.ts` - `X-Agent-Token` merged into existing headers for `/api/classify-commits`
- `src/lib/ai/providers/gemini-cli.ts` - `X-Agent-Token` added to `/api/gemini/chat` POST and `/api/auth/status/gemini` GET
- `src/app/api/ai/cli-status/route.ts` - `X-Agent-Token` added to `proxyStatus` GET and login POST; `AGENT_URL` default fixed from 8010 to 8008
- `src/app/api/settings/claude-login/route.ts` - `X-Agent-Token` added to all four fetches (status/login/credentials/callback)
- `.env.example` - `PYTHON_AGENT_URL` → 8008; added `PYTHON_AGENT_TOKEN=""` with explanatory comment
- `Dockerfile.agent` - removed ttyd build stage and its now-unneeded build deps (cmake, build-essential, libjson-c-dev, libwebsockets-dev); removed `ttyd -p 7681 bash &` and `--reload`; `EXPOSE` trimmed to 8008 only
- `docker-compose.yml` - removed agent `ports:` block entirely (internal bridge only); app's `6809` publish bound to `127.0.0.1`; `PYTHON_AGENT_TOKEN=${PYTHON_AGENT_TOKEN:-}` added to both `app` and `agent` environment blocks

## Decisions Made
- Global FastAPI dependency chosen over per-route `Depends()` additions — guarantees future routes are covered without an easy-to-forget per-route edit, matching the plan's design.
- Fail-closed (503) when `PYTHON_AGENT_TOKEN` is unset, rather than fail-open — an operator forgetting to set the secret must not accidentally deploy an unauthenticated agent.
- Added `tests/conftest.py` (not in the original plan's file list) to make the token-dependent tests robust to pytest's file collection order, since `main.py`'s dependency reads the env var once at import time and Python caches the module.
- ttyd was deleted outright rather than firewalled — plan explicitly calls for removing the unauthenticated root shell, not just hiding it.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Existing `test_classify_commits.py` validation tests broke under the new global auth gate**
- **Found during:** Task 1 (running full python-agent test suite after adding the dependency)
- **Issue:** `test_endpoint_rejects_missing_commits` and `test_endpoint_rejects_malformed_diff_summary` expected `422` (Pydantic validation) but got `401` because the new global dependency runs before route/body validation.
- **Fix:** Added `X-Agent-Token: testtoken` header to both requests so they exercise route validation past the auth gate; added `tests/conftest.py` to guarantee the token env var is set before any test module imports `main`.
- **Files modified:** `python-agent/tests/test_classify_commits.py`, `python-agent/tests/conftest.py`
- **Verification:** `python -m pytest` (full suite) — 12/12 passing.
- **Committed in:** `f95aaa2` (part of Task 1's changes — see note below on commit attribution)

---

**Total deviations:** 1 auto-fixed (Rule 1 - bug, directly caused by Task 1's own change)
**Impact on plan:** Necessary correctness fix for tests broken by this task's own change. No scope creep — did not touch unrelated failing tests or warnings.

### Note on Task 1 commit attribution

Task 1's files (`python-agent/main.py`, `python-agent/run.py`, `python-agent/tests/test_agent_auth.py`, `python-agent/tests/conftest.py`, `python-agent/tests/test_classify_commits.py`) were staged via `git add` as usual, but by the time `git commit` ran, a concurrently-executing agent (working plan 20-01 in the same working tree, not an isolated worktree) had already run its own `git add`/`git commit` cycle and swept my staged files into its commit, `f95aaa2` ("feat(20-01): add auth guard to orphan collections routes (HARD-05)"). This was confirmed via `git show --stat f95aaa2`, which lists all five Task 1 files alongside the two 20-01 route files. The code content is correct and verified (tests pass, greps match); only the commit message/attribution is shared with a different plan due to a parallel-execution race in a shared working directory, not a plan deviation or code issue. Tasks 2 and 3 were committed immediately after staging (no gap) and landed cleanly in their own commits (`e512f7d`, `3de32b1`).

## Issues Encountered
- Parallel plan execution (20-01, 20-02, 20-03 running concurrently against the same working directory rather than isolated git worktrees) caused the Task 1 commit-attribution collision described above. No functional impact; documented for traceability.

## User Setup Required

**External configuration required before running docker compose.** Generate a random shared secret and set it in `.env` (not `.env.example`):

```bash
openssl rand -hex 32
```

Set `PYTHON_AGENT_TOKEN=<generated-value>` in `.env` — both the `app` and `agent` services read it via `${PYTHON_AGENT_TOKEN:-}` in `docker-compose.yml`, and both must have the identical value or every agent call will 401. For local (non-Docker) dev, set the same variable in `.env` before running `python-agent/run.py` and the Next.js dev server.

## Next Phase Readiness
- HARD-06 and HARD-07 requirements satisfied; agent is no longer reachable unauthenticated and no longer exposes a root shell.
- Port mismatch (8010 vs 8008) that could have caused silent connection failures in later phases is resolved.
- No blockers for Phase 20 plans 03/04 or downstream Phase 21-24 work.

---
*Phase: 20-front-door-security*
*Completed: 2026-07-07*

## Self-Check: PASSED

- FOUND: python-agent/tests/test_agent_auth.py
- FOUND: python-agent/tests/conftest.py
- FOUND: .planning/phases/20-front-door-security/20-02-SUMMARY.md
- FOUND commit: f95aaa2
- FOUND commit: e512f7d
- FOUND commit: 3de32b1
