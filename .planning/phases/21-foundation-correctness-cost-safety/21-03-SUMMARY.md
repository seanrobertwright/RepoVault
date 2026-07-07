---
phase: 21-foundation-correctness-cost-safety
plan: 03
subsystem: sync
tags: [graphql, p-queue, rate-limit, fastapi, pydantic, classifier, validation]

# Dependency graph
requires:
  - phase: 16-data-layer-sync-foundation
    provides: shared queueGraphQL p-queue singleton + handleGraphQLRateLimit + pauseUntil (SYNC-11/SYNC-10)
  - phase: 17-ai-commit-classifier
    provides: /api/classify-commits endpoint + Pydantic ClassifyRequest/Response contracts
provides:
  - GraphQL PR enrichment routed through the shared concurrency-4 queue with per-result rate-limit handling (FOUND-03)
  - Python classifier boundary rejects mismatched-SHA responses (422) and over-cap/over-long inputs (422) (COST-05)
affects: [provider-realignment, sync, classifier]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "All GitHub GraphQL traffic goes through queueGraphQL + handleGraphQLRateLimit (never direct cachedGitHubGraphQL)"
    - "Pydantic conlist(max_length) + Field(max_length) caps at the agent request boundary, enforced before the LLM is invoked"
    - "SHA-set reconciliation (requested == returned) as a semantic 422 guard after successful parse"

key-files:
  created:
    - python-agent/test_classify.py
  modified:
    - src/lib/graph/sync/enrich-prs.ts
    - src/lib/graph/sync/__tests__/enrich-prs.test.ts
    - python-agent/main.py
    - python-agent/models.py

key-decisions:
  - "SHA mismatch is a hard 422 (no parse-retry) — added `except HTTPException: raise` before the generic Exception handler so the deliberate 422 is not swallowed into the retry-then-502 path"
  - "Reused the existing cachedGitHubGraphQL mock in enrich-prs.test.ts — queueGraphQL calls it through the real queue, so pause behavior is asserted end-to-end via a queue.pause spy + queue.isPaused"
  - "Input caps set to MAX_COMMITS_PER_BATCH=20 (matches TS chunkCommits(_,20)), message 10k, explanation 2k, files 300, filename 500, sha 64"

patterns-established:
  - "Enrichment loop calls handleGraphQLRateLimit per result so a GraphQL budget exhaustion pauses the shared REST+GraphQL queue instead of hard-failing the sync"
  - "Classifier boundary tests bypass the global X-Agent-Token dependency via app.dependency_overrides and monkeypatch main._call_claude (no real model call)"

requirements-completed: [FOUND-03, COST-05]

# Metrics
duration: 8min
completed: 2026-07-07
---

# Phase 21 Plan 03: Queue-routed GraphQL enrichment + classifier boundary hardening Summary

**GraphQL PR enrichment now flows through the shared concurrency-4 p-queue with per-result `handleGraphQLRateLimit`, and the Python classifier rejects mismatched-SHA responses and over-cap/over-long batches with 422.**

## Performance

- **Duration:** ~8 min
- **Started:** 2026-07-07T15:44:00Z
- **Completed:** 2026-07-07T15:49:00Z
- **Tasks:** 2
- **Files modified:** 5 (1 created)

## Accomplishments
- FOUND-03: `enrich-prs.ts` replaced its direct `cachedGitHubGraphQL` call (which bypassed the shared queue and never invoked rate-limit handling) with `queueGraphQL`, and now calls `handleGraphQLRateLimit` after every result — so a GraphQL budget exhaustion pauses the shared REST+GraphQL queue instead of firing ~2000 sequential PR queries past a paused REST bucket.
- COST-05: `/api/classify-commits` now reconciles the requested vs returned SHA sets after a successful parse and rejects any partial/fabricated batch with 422; the `except HTTPException: raise` guard keeps that 422 from being swallowed by the parse-retry path.
- COST-05: `models.py` gained Pydantic caps — `conlist(commits, max_length=20)` (matching the TS `chunkCommits(_,20)` contract), plus message/explanation/filename/files/sha length caps — so over-cap and over-long requests 422 before the LLM is ever invoked. Existing `CommitType`/`Domain` Literal enum validation preserved.
- New `python-agent/test_classify.py` proves mismatched-SHA → 422, over-cap batch → 422, over-long message → 422, and exact match → 200.

## Task Commits

Each task was committed atomically:

1. **Task 1: FOUND-03 — route GraphQL PR enrichment through the shared queue** - `67b5ced` (fix)
2. **Task 2: COST-05 — Python SHA reconciliation + input caps** - `38795ee` (fix)

## Files Created/Modified
- `src/lib/graph/sync/enrich-prs.ts` - Enrichment loop uses `queueGraphQL` + calls `handleGraphQLRateLimit` per result (was direct `cachedGitHubGraphQL`)
- `src/lib/graph/sync/__tests__/enrich-prs.test.ts` - Added `__resetQueueForTests()` in beforeEach; pause-on-remaining:0 and no-pause-while-budget-remains assertions via a `queue.pause` spy
- `python-agent/main.py` - SHA-set reconciliation with 422 raise + `except HTTPException: raise` guard in `classify_commits`
- `python-agent/models.py` - `conlist`/`Field(max_length=...)` caps on commits, message, explanation, files, filename, sha
- `python-agent/test_classify.py` - New pytest suite for the classifier boundary (422 cases + happy path)

## Decisions Made
- SHA mismatch raises a hard 422 with no retry; added `except HTTPException: raise` ahead of the generic `except Exception` so the deliberate rejection is not caught by the parse-retry logic and downgraded to a 502.
- Kept the existing `cachedGitHubGraphQL` module mock in the TS test rather than mocking `queueGraphQL` directly — the real queue runs, so the pause is asserted end-to-end (spy on `queue.pause` + `queue.isPaused`).
- Cap values chosen to match the established TS batch contract (20 commits) with generous field limits (message 10k, explanation 2k, files 300).

## Deviations from Plan

None - plan executed exactly as written. (The `except HTTPException: raise` guard is an in-scope correctness detail of the task's own 422 raise, not an unplanned change.)

## Issues Encountered
- The mismatched-SHA test emitted a harmless post-run `Failed to export span batch code: 404` from Langfuse (no valid export endpoint in the test env). It occurs after assertions pass and does not affect the pytest exit code (0). No mock added since it is non-blocking.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- All GitHub GraphQL traffic now respects the shared rate-limit queue (SYNC-11 fully holds); no direct cache-helper calls remain in enrichment.
- Classifier boundary is hardened against partial/fabricated batches and oversized inputs, ready for provider-realignment work in Phase 22.
- Wave-1 file-disjoint contract honored: only enrich-prs.ts, python-agent/main.py, python-agent/models.py (+ their tests) were touched.

---
*Phase: 21-foundation-correctness-cost-safety*
*Completed: 2026-07-07*

## Self-Check: PASSED

All modified/created files present on disk; both task commits (`67b5ced`, `38795ee`) exist in git history.
