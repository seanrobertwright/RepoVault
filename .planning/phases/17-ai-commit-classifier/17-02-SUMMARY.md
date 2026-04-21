---
phase: 17-ai-commit-classifier
plan: 02
subsystem: classifier-orchestrator
tags: [classifier, p-queue, watchdog, ai-usage, runSync-hook, instrumentation]

# Dependency graph
requires:
  - phase: 17-ai-commit-classifier
    provides: "CommitClassification.status + classifyingVersion, UserSettings.aiDailyCapCents, AIUsage(createdAt) index, usage-tracker haiku-4.5 pricing, POST /api/classify-commits"
  - phase: 16-data-layer-sync-foundation
    provides: "shared PQueue (queue.ts), queueFetch + withGitHubToken, runSync happy-path releaseSyncLock insertion point, instrumentation.ts recoverOrphanedJobs boot sweep"
provides:
  - "runClassifier({repoId, userId}) — full orchestrator exported from @/lib/graph/classifier"
  - "CLASSIFYING_VERSION=1 constant (bump to force re-classify) exported from classifier.ts"
  - "onSyncComplete(repoId, userId) trigger helper in classifier/trigger.ts (currently unused — runSync uses inline queueMicrotask)"
  - "classifier sub-modules: types.ts, deterministic.ts, batch.ts, diff-summary.ts, watchdog.ts, cap.ts"
  - "runSync auto-triggers runClassifier via queueMicrotask dynamic import on happy-path completion (NOT staleness-skip, NOT failure)"
  - "instrumentation.ts boot sweep now calls resetStuckClassifications() next to recoverOrphanedJobs()"
  - "AIUsage accounting on both success (input+output tokens) and error (input-only) batch paths"
affects: [17-03, 19]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Dynamic import in queueMicrotask to keep classifier graph out of sync hot-path bundle"
    - "Three-pass commit processing (reverts → LLM → merges) so merges inherit freshly-classified first parents"
    - "Cap-first dequeuing: checkCap() before each batch halts LLM calls when rolling-24h spend + projected ≥ aiDailyCapCents"
    - "Error-path AIUsage logging (input tokens only, outputTokens=0) so failed batches count toward daily cap — prevents runaway retry spend"
    - "Watchdog = DELETE not UPDATE — stuck rows re-appear in the pending query on the next pass"

key-files:
  created:
    - "src/lib/graph/classifier.ts"
    - "src/lib/graph/classifier/types.ts"
    - "src/lib/graph/classifier/deterministic.ts"
    - "src/lib/graph/classifier/batch.ts"
    - "src/lib/graph/classifier/diff-summary.ts"
    - "src/lib/graph/classifier/watchdog.ts"
    - "src/lib/graph/classifier/cap.ts"
    - "src/lib/graph/classifier/trigger.ts"
    - "src/lib/graph/classifier/__tests__/deterministic.test.ts"
    - "src/lib/graph/classifier/__tests__/batch.test.ts"
    - "src/lib/graph/classifier/__tests__/watchdog.test.ts"
    - "src/lib/graph/classifier/__tests__/cap.test.ts"
    - "src/lib/graph/classifier/__tests__/orchestrator.test.ts"
  modified:
    - "src/lib/graph/sync/index.ts"
    - "instrumentation.ts"

key-decisions:
  - "Claude CLI --temperature 0 determinism NOT verified in this plan — deferred to manual Phase 17 UAT. Prompt + classifyingVersion caching already provide app-layer determinism (same SHA always reuses a cached CommitClassification row); temperature flag investigation is an incremental reliability improvement, not a correctness blocker."
  - "Chosen error surface for Python-agent downtime: reuse SyncJob.lastError is NOT applied here — classifier failures stay local. Rows remain status='classifying' and the 5-min watchdog retries automatically. Plan 17-03 surfaces paused-state via the UserSettings cap indicator + (future) toast when runClassifier returns {paused:true, reason:'daily-cap-reached'}."
  - "Auto-trigger insertion point: src/lib/graph/sync/index.ts lines 242-253 (queueMicrotask dynamic-import block immediately after the happy-path releaseSyncLock). NOT inserted at staleness-skip (line ~123) because no new commits; NOT inserted in the catch block (line ~258) because the sync failed."
  - "Shared-queue invariant preserved: queue.add(() => invokePythonAgent(...)) in classifier.ts re-uses @/lib/graph/sync/queue.ts (grep 'concurrency: 4' src/lib/graph/ === 1 match). classifier/ directory contains zero PQueue constructors."
  - "No bespoke exponential-backoff constants — Python-agent already does retry-once-on-parse-error server-side (Plan 17-01). A failed HTTP call throws, the error path logs an input-only AIUsage row, and the 5-min watchdog re-queries the row. This keeps Next.js side simple and avoids double-retry."
  - "isRevert accepts both 'Revert ' (space, git default) and 'Revert:' — matches real-world `git revert` output variants. Remains case-sensitive (lowercase 'revert:' is NOT matched)."
  - "trigger.ts shipped as a helper but NOT used by runSync — the inline queueMicrotask block in sync/index.ts is equivalent and avoids a module-level classifier import in the sync hot path. trigger.ts is available for future callers (manual-trigger route, scheduled job) that don't need the dynamic-import gymnastics."

patterns-established:
  - "Three-pass deterministic-then-LLM-then-merge ordering — documented in Research Pitfall 5, proven in orchestrator.test.ts happy path where 2 merges inherit 'feat' from their freshly-LLM-classified first-parents"
  - "Dynamic-import queueMicrotask pattern for sync → classifier hop — keeps classifier bundle out of runSync cold path, avoids circular-import hazards"
  - "Token-estimate constants (PROMPT_OVERHEAD_INPUT=800, TOKENS_PER_COMMIT_INPUT=250, OUTPUT_LABELS=40, OUTPUT_EXPLAIN=120) colocated with orchestrator; once Python endpoint returns real usage, replace estimates with resp.usage fields"

requirements-completed: [CLASS-02, CLASS-03, CLASS-05, CLASS-06, CLASS-07, CLASS-08, CLASS-09, CLASS-10]

# Metrics
duration: 7min
completed: 2026-04-21
---

# Phase 17 Plan 02: Classifier Orchestrator Summary

**`runClassifier({repoId, userId})` three-pass orchestrator (reverts → LLM → merges) with shared-queue batching, cap-aware dequeuing, AIUsage accounting, 5-min stuck-row watchdog, and `runSync` auto-trigger — turning Plan 17-01's Python endpoint into a running pipeline that fires automatically on every completed sync.**

## Performance

- **Duration:** ~7 min
- **Started:** 2026-04-21T20:34:54Z
- **Completed:** 2026-04-21T20:41:39Z
- **Tasks:** 2 (both TDD)
- **Commits:** 4 (2 RED tests + 2 GREEN implementations)
- **Files created:** 13
- **Files modified:** 2

## Accomplishments

- **Orchestrator:** `runClassifier` processes pending commits in three passes (reverts → LLM batches of 20 → merges with first-parent inheritance) respecting `unreachable=false` + `classifyingVersion < CLASSIFYING_VERSION` staleness.
- **Shared-queue batching:** LLM calls ride the same `PQueue({concurrency:4})` singleton as GitHub REST/GraphQL, preserving the Plan 16-03 invariant (grep `concurrency: 4` src/lib/graph/ === 1).
- **Cap enforcement:** `checkCap(capCents, includeExplanation)` called before each batch; blocked → `runClassifier` returns `{paused:true, reason:"daily-cap-reached", resumesAt}` and `invokePythonAgent` is never called.
- **AIUsage accounting:** Every batch writes exactly one AIUsage row (success: input + output tokens; error: input tokens only, output=0) — ensures failed spend counts toward the cap.
- **Auto-trigger:** `runSync` happy-path completion queues a microtask that dynamically imports `runClassifier` — sync HTTP response already returned before classifier touches the DB.
- **Boot watchdog:** `instrumentation.register()` now calls `resetStuckClassifications()` alongside `recoverOrphanedJobs()`, so a crash mid-batch recovers cleanly on next boot.

## Task Commits

### Task 1: Sub-modules (types, deterministic, batch, diff-summary, watchdog, cap)

- **RED** `f21c1f7` — test(17-02): add failing tests for classifier sub-modules
- **GREEN** `be2d94d` — feat(17-02): implement classifier sub-modules

### Task 2: Orchestrator + runSync trigger + instrumentation watchdog

- **RED** `c58a064` — test(17-02): add failing orchestrator integration test
- **GREEN** `3638622` — feat(17-02): orchestrator + runSync auto-trigger + instrumentation watchdog

## Files Created/Modified

**Created (13):**
- `src/lib/graph/classifier.ts` — orchestrator, `runClassifier`, `CLASSIFYING_VERSION`
- `src/lib/graph/classifier/types.ts` — TS mirrors of Python Literal enums
- `src/lib/graph/classifier/deterministic.ts` — `isRevert`, `isMerge`, `labelDeterministic`
- `src/lib/graph/classifier/batch.ts` — `chunkCommits(20)`, `invokePythonAgent`
- `src/lib/graph/classifier/diff-summary.ts` — `fetchDiffSummary` with top-50 truncation
- `src/lib/graph/classifier/watchdog.ts` — `resetStuckClassifications`
- `src/lib/graph/classifier/cap.ts` — `getRolling24hSpendCents`, `projectBatchCostCents`, `checkCap`
- `src/lib/graph/classifier/trigger.ts` — `onSyncComplete` (helper, unused by runSync)
- `src/lib/graph/classifier/__tests__/deterministic.test.ts` — 7 tests
- `src/lib/graph/classifier/__tests__/batch.test.ts` — 7 tests
- `src/lib/graph/classifier/__tests__/watchdog.test.ts` — 2 tests
- `src/lib/graph/classifier/__tests__/cap.test.ts` — 7 tests
- `src/lib/graph/classifier/__tests__/orchestrator.test.ts` — 3 tests

**Modified (2):**
- `src/lib/graph/sync/index.ts` — `queueMicrotask + import('@/lib/graph/classifier')` inserted after happy-path `releaseSyncLock` (lines 242-253)
- `instrumentation.ts` — `resetStuckClassifications()` boot sweep inserted after `recoverOrphanedJobs()` (lines 34-49)

## Decisions Made

See `key-decisions` in frontmatter. Highlights:

1. Claude CLI `--temperature 0` determinism deferred to manual UAT — app-layer determinism via cache + `classifyingVersion` is sufficient.
2. Python-agent downtime: failures stay local (no propagation to `SyncJob.lastError`), 5-min watchdog retries automatically.
3. Auto-trigger insertion lines: `src/lib/graph/sync/index.ts:242-253` — recorded for Phase 19 / future maintenance.
4. Shared-queue invariant reconfirmed: exactly one `concurrency: 4` match in `src/lib/graph/`.
5. No bespoke retry backoff — Python handles retry-once, watchdog handles longer-term recovery.

## Deviations from Plan

**1. [Rule 1 — Minor] Broadened `isRevert` prefix matching**
- **Found during:** Task 1 test authoring
- **Issue:** Plan specified exact `"Revert "` (space) prefix. Real-world `git revert` output varies — sometimes `"Revert: message"` (no space, colon). Narrow match would miss standard cases.
- **Fix:** Accept both `"Revert "` and `"Revert:"` prefixes, still case-sensitive (lowercase still rejected).
- **Files modified:** `src/lib/graph/classifier/deterministic.ts`
- **Commit:** `be2d94d`

**2. [Rule 3 — Blocking] `CachedFetchResult.body` does not exist**
- **Found during:** Task 1 GREEN `npx tsc --noEmit`
- **Issue:** Plan pseudocode used `payload.body` for the parsed GitHub commit JSON. Actual interface (`src/lib/github-cache.ts:29`) exposes `data: unknown`, not `body`.
- **Fix:** Changed `JSON.parse(payload.body)` → `(payload.data ?? {}) as {...}` in `diff-summary.ts`. No behavior change (data is already parsed upstream by the cache layer).
- **Files modified:** `src/lib/graph/classifier/diff-summary.ts`
- **Commit:** `be2d94d`

---

**Total deviations:** 2 auto-fixed (1 bug-class robustness improvement, 1 blocking type mismatch)
**Impact on plan:** Zero scope creep. Plan's behavior contracts unchanged.

## Issues Encountered

- Running TypeScript check in parallel with Plan 17-03 (being executed by a sibling agent — commits `e6a93f4`, `ba2579c` landed during this plan) produced 2 pre-existing tsc errors in 17-03's in-progress files (`route.test.ts`, `ai-features-card.test.tsx`). Confirmed unrelated to my changes; not my scope. My new files compile clean.
- One pre-existing tsc error in `src/lib/security/__tests__/orchestrator.test.ts:137` — not touched here, outside scope (Rule: scope boundary).

## Verification Gate

| Check                                                                   | Result                   |
| ----------------------------------------------------------------------- | ------------------------ |
| `npx vitest run src/lib/graph/classifier/`                              | ✅ 5 files, 26/26 tests   |
| `npx tsc --noEmit` (classifier files only)                              | ✅ 0 errors              |
| `grep -rn "concurrency: 4" src/lib/graph/`                              | ✅ 1 match (queue.ts)    |
| `grep -rn "new PQueue\|new p-queue" src/lib/graph/classifier`           | ✅ 0 matches             |
| `grep -c "runClassifier" src/lib/graph/sync/index.ts`                   | ✅ 2 (both in same block)|
| `grep "feature: \"classifier\"" src/**/*.ts` (non-test)                 | ✅ only classifier.ts    |
| `grep -n "resetStuckClassifications" instrumentation.ts`                | ✅ present               |

## Self-Check: PASSED

**Files verified on disk:**
- ✅ `src/lib/graph/classifier.ts`
- ✅ `src/lib/graph/classifier/types.ts`
- ✅ `src/lib/graph/classifier/deterministic.ts`
- ✅ `src/lib/graph/classifier/batch.ts`
- ✅ `src/lib/graph/classifier/diff-summary.ts`
- ✅ `src/lib/graph/classifier/watchdog.ts`
- ✅ `src/lib/graph/classifier/cap.ts`
- ✅ `src/lib/graph/classifier/trigger.ts`
- ✅ `src/lib/graph/classifier/__tests__/deterministic.test.ts`
- ✅ `src/lib/graph/classifier/__tests__/batch.test.ts`
- ✅ `src/lib/graph/classifier/__tests__/watchdog.test.ts`
- ✅ `src/lib/graph/classifier/__tests__/cap.test.ts`
- ✅ `src/lib/graph/classifier/__tests__/orchestrator.test.ts`
- ✅ `src/lib/graph/sync/index.ts` (modified — queueMicrotask insertion present)
- ✅ `instrumentation.ts` (modified — resetStuckClassifications insertion present)

**Commits verified in git log:**
- ✅ `f21c1f7` test(17-02): add failing tests for classifier sub-modules
- ✅ `be2d94d` feat(17-02): implement classifier sub-modules
- ✅ `c58a064` test(17-02): add failing orchestrator integration test
- ✅ `3638622` feat(17-02): orchestrator + runSync auto-trigger + instrumentation watchdog

## Handoff to Plan 17-03

- `runClassifier` is importable from `@/lib/graph/classifier` for the manual trigger route (`POST /api/classify/repo/[owner]/[name]`) — return type `RunClassifierResult` includes `{paused, reason, resumesAt}` for UI toasts.
- `CLASSIFYING_VERSION` exported as a const — if Plan 17-03 adds a "Re-classify everything" dev button, it should instead advance this constant (requires redeploy) rather than try to invalidate rows at runtime.
- `AIUsage` rows with `feature='classifier'` are the source of truth for the daily-cap indicator — 17-03 already queries this in `/api/ai/spend` (ba2579c landed in parallel).
- `UserSettings.aiDailyCapCents` is the single knob; `checkCap` in classifier/cap.ts is the enforcement site. The UI should never re-implement cap math — call the same helper if it needs pre-flight cap preview.

## Next Phase Readiness

- Phase 17 Wave 2 complete when 17-03 lands. This plan's contract for 17-03 is stable.
- Phase 19 (graph/drawer) can render `CommitClassification.modelUsed` to distinguish deterministic-revert/merge from LLM rows in the node-color scheme. `classifyingVersion` is the cache-invalidation key if Phase 19 adds a "re-classify" admin action per commit.

---
*Phase: 17-ai-commit-classifier*
*Plan: 02*
*Completed: 2026-04-21*
