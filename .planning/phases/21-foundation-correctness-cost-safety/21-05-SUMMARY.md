---
phase: 21-foundation-correctness-cost-safety
plan: 05
subsystem: ai-classifier
tags: [prisma, classifier, cost-safety, abort-signal, circular-import, deterministic, merges]

# Dependency graph
requires:
  - phase: 21-04
    provides: classifier single-flight lock + 65-min watchdog; the classifier.ts baseline this plan edits on top of
provides:
  - src/lib/graph/classifier/version.ts leaf module — single source of truth for CLASSIFYING_VERSION (breaks the classifier<->deterministic import cycle)
  - deterministic writeClassification stamps classifyingVersion on create AND update so a CLASSIFYING_VERSION bump re-classifies reverts/merges once and then converges
  - diff-fetch resilience — one 404/403 diff falls back to an empty summary (per-commit .catch) instead of aborting the whole classifier run
  - Pass-3 merges processed oldest-first so a merge-of-merge inherits its first-parent merge's real trunk type, not the chore fallback
  - AbortSignal.timeout on the Python-agent fetch (env-overridable, 60s default) so a hung agent can't hold a shared p-queue slot indefinitely
affects: [22-provider-realignment, classifier, sync-shared-queue]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Leaf-constant module (version.ts) to break an A<->B import cycle while keeping a single source of truth: both modules import the const from the dependency-free leaf; the original owner re-exports it for API stability"
    - "Per-item resilience in a batched Promise.all via .catch(() => fallback).then(shape) so one rejection degrades to a fallback value instead of rejecting the whole batch"
    - "Bounded external round-trip via fetch signal: AbortSignal.timeout(ms); the caller's existing per-batch catch treats the TimeoutError as a normal batch failure (watchdog reclaims the rows)"

key-files:
  created:
    - src/lib/graph/classifier/version.ts
  modified:
    - src/lib/graph/classifier.ts
    - src/lib/graph/classifier/deterministic.ts
    - src/lib/graph/classifier/batch.ts
    - src/lib/graph/classifier/__tests__/deterministic.test.ts
    - src/lib/graph/classifier/__tests__/orchestrator.test.ts
    - src/lib/graph/classifier/__tests__/batch.test.ts

key-decisions:
  - "Used the version.ts leaf module (Pitfall 5) rather than importing CLASSIFYING_VERSION back from classifier.ts. classifier.ts already imports deterministic.ts, so the reverse import would form a cycle; while ESM live-bindings would likely tolerate it (the const is only read at call-time), the leaf module is unambiguously safe and keeps a single `= 1` assignment. classifier.ts imports + re-exports it, preserving the existing `import { CLASSIFYING_VERSION } from '@/lib/graph/classifier'` public API used by orchestrator.test.ts"
  - "Genuine RED for COST-03 came from the UPDATE path, not the create path: schema default classifyingVersion=1 equals CLASSIFYING_VERSION=1, so a create-path equality assertion passes trivially. Seeding a pre-existing stale row at version 0 and re-classifying it exposes the missing `update` stamp (stays 0 without the fix) — this is the convergence bug the fix closes"
  - "COST-04(a) implemented with per-commit `.catch` returning an empty DiffSummary (not Promise.allSettled) so the downstream CommitInput[] shape is preserved with zero unwrapping; the whole block moved inside the existing per-batch try so the fallback path and the queue.add path share one error boundary"
  - "COST-04(c) timeout is env-overridable (PYTHON_AGENT_TIMEOUT_MS) with a 60s production default, read at call-time so the batch unit test can inject a 20ms timeout and assert the AbortSignal fires without waiting the full minute"

requirements-completed: [COST-03, COST-04]

# Metrics
duration: 12min
completed: 2026-07-07
status: complete
---

# Phase 21 Plan 05: Classifier Cost-Safety Correctness (classifyingVersion + diff/merge/timeout resilience) Summary

**The deterministic classifier now stamps `classifyingVersion` on create AND update so bumping the version converges instead of re-pending reverts/merges forever; one bad diff fetch falls back to an empty summary instead of aborting the whole run; merges are labeled oldest-first so a merge-of-merge inherits its real trunk type; and the Python-agent fetch is bounded by an AbortSignal.timeout so a hung agent can't wedge the shared queue.**

## Performance
- **Duration:** ~12 min
- **Completed:** 2026-07-07
- **Tasks:** 2 (both TDD: RED -> GREEN)
- **Files:** 7 (1 created, 6 modified)

## Accomplishments
- **COST-03 — deterministic classifyingVersion stamp + cycle break:** `writeClassification` (deterministic.ts) now writes `classifyingVersion: CLASSIFYING_VERSION` on both the `create` and `update` branches of its upsert, mirroring the LLM path. Previously the deterministic path left the schema default (1), so once `CLASSIFYING_VERSION` is bumped past the default, the pending query (`classifyingVersion < CLASSIFYING_VERSION`) re-selected every revert/merge on every run forever (never converged). A new `version.ts` leaf module holds the single `CLASSIFYING_VERSION` constant, imported by both `classifier.ts` (which re-exports it for API stability) and `deterministic.ts`, breaking the potential `classifier -> deterministic -> classifier` import cycle (Research Pitfall 5).
- **COST-04(a) — diff-fetch isolation:** The `Promise.all(batch.map(fetchDiffSummary))` moved from OUTSIDE the per-batch `try` to INSIDE it, with each diff fetch guarded by `.catch()` that returns an empty `DiffSummary`. A single 404/403 diff no longer rejects the whole run and strands the batch in `classifying` — the failing commit is submitted with an empty diff and the rest of the batch proceeds.
- **COST-04(b) — oldest-first merges:** Pass 3 now calls `merges.reverse()` before labeling. The `merges` array inherits `committedAt: desc` (newest-first) from the pending query, but `labelDeterministic` reads the first-parent's classification — so a merge-of-merge whose first parent is an older merge must have that older merge labeled first, or it falls back to `chore`. Oldest-first ordering fixes the inheritance.
- **COST-04(c) — agent fetch timeout:** `invokePythonAgent` (batch.ts) now passes `signal: AbortSignal.timeout(timeoutMs)` (default 60s, overridable via `PYTHON_AGENT_TIMEOUT_MS`) to the agent fetch. A hung agent aborts with a TimeoutError, which the orchestrator's existing per-batch `catch` treats as a normal batch failure (rows stay `classifying`, reclaimed by the 65-min watchdog) — no uncaught rejection, no indefinitely-held shared p-queue slot.

## Task Commits
1. **Task 1: COST-03 classifyingVersion stamp** — `b2e9278` (test, RED) -> `0a29f01` (feat, GREEN)
2. **Task 2: COST-04 diff/merge/timeout resilience** — `78f5e98` (test, RED) -> `cc27223` (feat, GREEN)

## Files Created/Modified
- `src/lib/graph/classifier/version.ts` **(created)** — `export const CLASSIFYING_VERSION = 1;` leaf module; single source of truth, cycle-free
- `src/lib/graph/classifier.ts` — imports+re-exports CLASSIFYING_VERSION from version.ts; diff Promise.all moved inside the try with per-commit empty-summary `.catch`; `merges.reverse()` before Pass 3; added `DiffSummary` to the type import
- `src/lib/graph/classifier/deterministic.ts` — imports CLASSIFYING_VERSION from `./version`; `classifyingVersion` added to both upsert branches
- `src/lib/graph/classifier/batch.ts` — `PYTHON_AGENT_TIMEOUT_MS`-overridable timeout + `signal: AbortSignal.timeout(...)` on the agent fetch
- `src/lib/graph/classifier/__tests__/deterministic.test.ts` — create-path + update-path (stale-row convergence) + merge update-path classifyingVersion assertions
- `src/lib/graph/classifier/__tests__/orchestrator.test.ts` — bad-diff isolation case + merge-of-merge oldest-first inheritance case; `beforeEach` now `mockReset`s the diff mock and re-establishes the happy-path default so per-test implementations don't leak
- `src/lib/graph/classifier/__tests__/batch.test.ts` — hung-agent AbortSignal.timeout case; `afterEach` clears `PYTHON_AGENT_TIMEOUT_MS`

## Decisions Made
- **Leaf module over back-import (Pitfall 5):** version.ts is the unambiguously safe cycle break; keeps exactly one `= 1` assignment and preserves the `@/lib/graph/classifier` re-export that orchestrator.test.ts imports.
- **UPDATE path is the real RED for COST-03:** because the schema default (1) equals the current CLASSIFYING_VERSION (1), a create-path equality assertion is a trivial pass. The failing test seeds a stale version-0 row and re-classifies it — proving the `update` branch previously never stamped the version (the exact non-convergence bug).
- **Per-commit `.catch` (not `allSettled`):** preserves the `CommitInput[]` shape with no unwrapping, and the whole diff block shares the existing per-batch try/catch error boundary.
- **Call-time, env-overridable timeout:** lets the unit test inject a 20ms timeout and assert the AbortSignal is wired, without a 60s wait.

## Deviations from Plan
None material — the plan's own guidance was followed exactly (leaf module for the cycle, per-commit fallback, `reverse()` for oldest-first, `AbortSignal.timeout`). Two implementation notes:

**1. [Rule 3 - Blocking] Stale generated `.next/dev/types/validator.ts` broke `tsc --noEmit`**
- **Found during:** Task 1 verification
- **Issue:** `npx tsc --noEmit` reported a single `TS1128` error in `.next/dev/types/validator.ts:1497` — a truncated/corrupt Next.js generated build-cache artifact (gitignored, tsconfig only excludes node_modules). Zero errors in `src/`.
- **Fix:** Deleted the stale generated file (gitignored build output, regenerated by `next dev`); `tsc --noEmit` then exited 0 with no source errors. This is an out-of-scope pre-existing artifact, not caused by this plan's changes; the circular-import acceptance intent is fully met (no cycle error, clean compile).
- **Files modified:** none tracked (only a gitignored `.next/` artifact was removed).

**2. [Test hygiene] Diff mock reset in orchestrator `beforeEach`**
- **Found during:** Task 2
- **Issue:** The shared `fetchDiffSummaryMock` used `mockClear()` in `beforeEach`, which keeps implementations. The COST-04(a) test sets a per-test `mockImplementation` (throwing for one sha), which would leak into later tests.
- **Fix:** Changed `beforeEach` to `mockReset()` + re-establish the happy-path `mockResolvedValue`. Behavior for existing tests is unchanged (they still see the default empty-diff resolve).

## Verification
- `npx vitest run src/lib/graph/classifier/__tests__/deterministic.test.ts` — 11/11 green
- `npx vitest run src/lib/graph/classifier/__tests__/orchestrator.test.ts src/lib/graph/classifier/__tests__/batch.test.ts` — 15/15 green
- `npx tsc --noEmit` — exit 0, no source errors (after clearing a stale gitignored `.next` artifact)
- **Full suite: 287/287 tests green (60 files)** — up from 281 in Plan 04 (+6 new fixtures), well above the 254+ floor
- Acceptance greps all pass: deterministic `classifyingVersion` count = 2; single `CLASSIFYING_VERSION = ` assignment (version.ts only); classifier `.catch` present inside the diff region; `merges.reverse()` present; `AbortSignal.timeout` present in batch.ts

## User Setup Required
None. `PYTHON_AGENT_TIMEOUT_MS` is optional (defaults to 60s); set it only to tune the agent fetch timeout.

## Self-Check: PASSED
- All created/modified files exist on disk (verified).
- All four task commits exist in git history (`b2e9278`, `0a29f01`, `78f5e98`, `cc27223`).
