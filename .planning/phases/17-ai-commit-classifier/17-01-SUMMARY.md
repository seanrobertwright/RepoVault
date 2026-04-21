---
phase: 17-ai-commit-classifier
plan: 01
subsystem: classifier-contracts
tags: [prisma, migration, pricing, pydantic, fastapi, pytest, langfuse]

# Dependency graph
requires:
  - phase: 16-data-layer-sync-foundation
    provides: "CommitClassification, UserSettings, AIUsage models; libsql adapter + WAL; _call_claude + _extract_json in python-agent"
provides:
  - "CommitClassification.status (String, default 'classifying') for 3-state classifier machine (classifying → classified | failed)"
  - "UserSettings.aiDailyCapCents (Int, default 500 = $5.00/day hard cap) for Plan 17-03 spend indicator + enforcement"
  - "AIUsage @@index([createdAt]) for rolling-24h SUM query (Research Pitfall 6)"
  - "usage-tracker.ts COST_PER_1K entry 'claude-haiku-4-5-20251001' ($1/M input, $5/M output) + __test__ export"
  - "python-agent CommitType Literal (11 types) + Domain Literal (5 domains) for strict enum validation"
  - "ClassifyRequest / ClassifyResult / ClassifyResponse / DiffFile / DiffSummary / TruncatedFiles / CommitInput Pydantic models"
  - "POST /api/classify-commits endpoint: Langfuse-traced, retry-once-on-parse-error, HTTP 502 on final failure"
  - "pytest + httpx test harness in python-agent with 6 green contract tests"
affects: [17-02, 17-03]

# Tech tracking
tech-stack:
  added:
    - "pytest>=8.0.0 (installed 9.0.3)"
    - "httpx>=0.27.0 (fastapi.testclient backend)"
  patterns:
    - "__test__ export pattern to expose private helpers for Vitest without widening public API"
    - "libsql-client direct migration helper (scripts/apply-migration-17-01.mjs) when `npx prisma migrate deploy` is blocked by dev-server lock — applies SQL via the same adapter Prisma uses, then records the migration in _prisma_migrations so `prisma migrate status` stays consistent"
    - "Langfuse root span ('python-agent-classify-commits') wrapping per-attempt generation span ('claude-cli-classification') — mirrors /api/recommendations template"
    - "Pydantic Literal enums at module scope (CommitType, Domain) reused across request + response models for single-source-of-truth validation"

key-files:
  created:
    - "prisma/migrations/20260421_classifier_status/migration.sql"
    - "python-agent/pytest.ini"
    - "python-agent/tests/__init__.py"
    - "python-agent/tests/test_classify_commits.py"
    - "scripts/apply-migration-17-01.mjs"
  modified:
    - "prisma/schema.prisma"
    - "src/lib/ai/usage-tracker.ts"
    - "src/lib/ai/__tests__/usage-tracker.test.ts"
    - "python-agent/models.py"
    - "python-agent/main.py"
    - "python-agent/requirements.txt"

key-decisions:
  - "Migration applied via scripts/apply-migration-17-01.mjs (libsql direct) because Prisma migrate deploy failed with 'database is locked' — dev server holds an open WAL connection that conflicts with migrate engine's exclusive lock; helper script writes to _prisma_migrations so Prisma CLI remains in sync"
  - "__test__ export added to usage-tracker.ts (const __test__ = { estimateCost }) — keeps estimateCost internal while enabling regression guard on haiku-4.5 pricing"
  - "Extended the existing usage-tracker.test.ts rather than creating a new file — avoids two test files for one module; preserves prior coverage intact"
  - "classify_commits uses model='claude-haiku-4-5-20251001' hard-coded (matches _call_claude default) — will become plumbing for Plan 17-02's orchestrator injection point"
  - "No ClassifyRequest naming collision in python-agent/models.py — existing models are Recommendation*, no overlap"

patterns-established:
  - "Python-agent endpoint template: Langfuse root + per-attempt generation spans, retry-once, HTTPException 502 on final failure, langfuse.flush() before raise/return"
  - "Direct-SQL migration fallback when Prisma migrate engine is blocked (documented for future dev-server-running scenarios)"

requirements-completed: [CLASS-01, CLASS-04, CLASS-06, CLASS-07, CLASS-10, CLASS-11]

# Metrics
duration: 6min
completed: 2026-04-21
---

# Phase 17 Plan 01: Classifier Contracts Summary

**Schema migration (`status` + `aiDailyCapCents` + `AIUsage(createdAt)` index), `claude-haiku-4-5-20251001` pricing with regression test, and Python FastAPI `/api/classify-commits` endpoint with Pydantic enum validation — landing every shared contract Plans 17-02/03 will consume in parallel.**

## Performance

- **Duration:** ~6 min
- **Tasks:** 2 (both TDD)
- **Commits:** 4 (2 RED tests + 2 GREEN implementations)
- **Files created:** 5 | **Files modified:** 6

## Tasks Completed

### Task 1: Schema migration + usage-tracker pricing entry
- **Commit (RED):** `1be5366` — test(17-01): add failing tests for claude-haiku-4-5-20251001 pricing
- **Commit (GREEN):** `5ac466e` — feat(17-01): add classifier schema + haiku-4.5 pricing
- **Schema additions (exact line numbers for Plan 17-02's grep reference):**
  - `prisma/schema.prisma:282` → `aiDailyCapCents        Int       @default(500)` inside `model UserSettings`
  - `prisma/schema.prisma:338` → `@@index([createdAt])` inside `model AIUsage`
  - `prisma/schema.prisma:477` → `status             String   @default("classifying")` inside `model CommitClassification`
- **Pricing entry:** `src/lib/ai/usage-tracker.ts:6` — `"claude-haiku-4-5-20251001": { input: 0.001, output: 0.005 }`
- **Verification:** `npx prisma validate` ✅, `npx vitest run src/lib/ai/__tests__/usage-tracker.test.ts` → 6/6 green (3 new + 3 pre-existing)

### Task 2: Pydantic models + /api/classify-commits + pytest
- **Commit (RED):** `a2d3217` — test(17-01): add failing pytest coverage for classify-commits contract
- **Commit (GREEN):** `04395cd` — feat(17-01): add /api/classify-commits endpoint + Pydantic contracts
- **Endpoint:** `python-agent/main.py:660` — `@app.post("/api/classify-commits")`
- **Helper:** `python-agent/main.py:624` — `_build_classifier_prompt` (taxonomy rules + strict JSON schema)
- **Models:** `python-agent/models.py:20+` — `CommitType`, `Domain`, `DiffFile`, `TruncatedFiles`, `DiffSummary`, `CommitInput`, `ClassifyRequest`, `ClassifyResult`, `ClassifyResponse`
- **Verification:** `cd python-agent && python -m pytest -v tests/test_classify_commits.py` → 6/6 green

## Deviations from Plan

**1. [Rule 3 - Blocking] Prisma migrate deploy blocked by dev-server lock**
- **Found during:** Task 1 Step C
- **Issue:** `npx prisma migrate deploy` failed repeatedly with `SQLite database error: database is locked`. Running `next dev` holds an open WAL connection on `dev.db` that conflicts with the migrate engine's exclusive-lock requirement. Retry loop (5 attempts with 2s backoff) did not resolve.
- **Fix:** Created `scripts/apply-migration-17-01.mjs` which opens the same `@libsql/client` that Prisma's production adapter uses (WAL-aware, coexists with live connections), executes each DDL statement from the migration SQL file, and inserts a record into `_prisma_migrations` so `prisma migrate status` remains authoritative. Schema verified via `PRAGMA table_info` — all three changes present on disk.
- **Files modified:** `scripts/apply-migration-17-01.mjs` (new, committed)
- **Commit:** `5ac466e`
- **Follow-up note for Plan 17-02/17-03:** If future migrations hit the same lock, reuse this helper pattern. Long-term, a pre-commit/pre-migrate hook that stops `next dev` would be cleaner, but that's out of scope for this plan.

**2. [Minor] usage-tracker test file already existed**
- Plan said "create" `src/lib/ai/__tests__/usage-tracker.test.ts`, but the file already had 3 tests for `logUsage` + `getUsageStats` (from an earlier phase). Appended the 3 new `describe("estimateCost", ...)` blocks instead of replacing — keeps prior coverage.

**3. [Minor] pytest 9.0.3 installed instead of pinned 8.x**
- `pip install -r requirements.txt` resolved `pytest>=8.0.0` to 9.0.3 (latest), which caused a warning from pytest-asyncio 0.23.8 (`requires pytest<9`). All 6 tests still run green; pytest-asyncio is unused in this suite. No action needed; flag for follow-up if Plan 17-02 adds async pytest.

## Auth Gates

None — no Claude CLI or Anthropic API was invoked during testing (the two endpoint tests deliberately trip 422 before the LLM is called).

## Output Checklist (from plan `<output>` block)

- ✅ **Exact line numbers of schema additions documented** — see Task 1 above
- ✅ **Claude CLI `--temperature 0` support — Research Open Question #1: RESOLVED (Branch B, 2026-04-21 via Plan 17-04).**
  Investigation: `claude --help | grep -iE "temperature"` returned NO_MATCH, and the live probe `echo "say ok" | claude --model claude-haiku-4-5-20251001 -p --print --temperature 0` errored with `unknown option '--temperature'`. The CLI does not expose a temperature flag.
  Fix applied: `python-agent/main.py` `_call_claude` now carries an inline verified-limitation comment pointing to (1) pinned model, (2) cache-by-SHA + classifyingVersion in `src/lib/graph/classifier.ts`, and (3) a prompt-level determinism preamble ("respond deterministically; do not vary output between runs for identical inputs") prepended in `_build_classifier_prompt`. Regression locked by `python-agent/tests/test_classify_commits.py::test_prompt_contains_determinism_preamble`.
  CLASS-04 / ROADMAP Success Criterion 5 now satisfied via the documented three-layer determinism strategy.
- ✅ **No naming collisions in `python-agent/models.py`** — existing models are `Recommendation*` only; all new `Classify*` / `Diff*` / `CommitInput` / `CommitType` / `Domain` names are fresh. Plan 17-02 can freely mirror these in TS with matching camelCase-to-camelCase field names.
- ✅ **Plan 16-03 invariant intact:** `grep -rc "concurrency: 4" src/lib/graph/ | grep -v ":0"` returns exactly `src/lib/graph/sync/queue.ts:1` — no new PQueue was introduced by this plan.

## Wave 1 Verification Gate

| Check                                                            | Result |
| ---------------------------------------------------------------- | ------ |
| `npx prisma validate`                                            | ✅ 0    |
| `npx prisma migrate status` (via helper-recorded row)            | ✅ in-sync |
| `npx vitest run src/lib/ai/__tests__/usage-tracker.test.ts`      | ✅ 6/6  |
| `cd python-agent && python -m pytest -v`                         | ✅ 6/6  |
| `npx tsc --noEmit` (excluding pre-existing `.next/dev/types/*`)  | ✅ 0 errors |
| Side-effect: `grep -c "claude-haiku-4-5-20251001" usage-tracker.ts` | ✅ 1 |
| Side-effect: `grep -rc "concurrency: 4" src/lib/graph/`          | ✅ 1 (queue.ts) |

## Self-Check: PASSED

**Files verified on disk:**
- ✅ `prisma/migrations/20260421_classifier_status/migration.sql`
- ✅ `python-agent/pytest.ini`
- ✅ `python-agent/tests/__init__.py`
- ✅ `python-agent/tests/test_classify_commits.py`
- ✅ `scripts/apply-migration-17-01.mjs`
- ✅ schema + usage-tracker + models + main.py modifications verified via grep

**Commits verified in git log:**
- ✅ `1be5366` test(17-01): add failing tests for claude-haiku-4-5-20251001 pricing
- ✅ `5ac466e` feat(17-01): add classifier schema + haiku-4.5 pricing
- ✅ `a2d3217` test(17-01): add failing pytest coverage for classify-commits contract
- ✅ `04395cd` feat(17-01): add /api/classify-commits endpoint + Pydantic contracts

## Handoff to Plan 17-02 / 17-03

**Plan 17-02 (orchestrator) can now:**
- Read/write `CommitClassification.status` with values `classifying` / `classified` / `failed`
- Update `classifiedAt` on every transition (5-min watchdog cutoff)
- POST to `${PYTHON_AGENT_URL}/api/classify-commits` with `{commits: CommitInput[], includeExplanation: boolean}` and expect `{results: ClassifyResult[]}`
- Rely on Pydantic 422 for malformed batches — no need to pre-validate enum values client-side

**Plan 17-03 (UI) can now:**
- Render the daily-cap indicator from `UserSettings.aiDailyCapCents` (default 500¢)
- Query rolling-24h spend with `SUM(costEstimate) WHERE createdAt > now - 24h` — backed by the new index
- Rely on `usage-tracker.logUsage({model: "claude-haiku-4-5-20251001", ...})` producing accurate cost estimates (not the 5x-underpriced default fallback)
