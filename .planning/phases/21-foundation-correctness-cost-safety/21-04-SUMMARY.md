---
phase: 21-foundation-correctness-cost-safety
plan: 04
subsystem: ai-classifier
tags: [prisma, sqlite, single-flight-lock, watchdog, rate-limit, cost-safety, anthropic]

# Dependency graph
requires:
  - phase: 21-01
    provides: reconciled Prisma migration baseline (no bespoke apply-script) + shared REST/GraphQL p-queue with reactive 429 pause
provides:
  - ClassifierLock(repoId @id) table — DB-backed single-flight lock surviving restart/multi-instance
  - acquireClassifierLock/releaseClassifierLock (findUnique preflight + create in $transaction, stale-lock self-heal sweep)
  - runClassifier no-ops when the lock is held (concurrent sync auto-trigger + manual classify submit the pending set once)
  - watchdog cutoff raised 5min -> 65min so a rate-limit-paused (~1hr) batch is never deleted
  - missing-SHA rows re-pended directly (row deleted) instead of 6-min backdate, decoupled from the raised cutoff
affects: [22-provider-realignment, classifier, sync-auto-trigger]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "DB-backed single-flight lock mirroring sync/lock.ts: $transaction findUnique->create preflight, boolean acquire (no-op loser, no throw), idempotent deleteMany release, self-heal sweep of stale rows"
    - "Missing-item recovery via row deletion (re-pend through the 'classification IS NULL' pending branch) rather than timestamp backdating tied to a watchdog window"

key-files:
  created:
    - prisma/migrations/20260707160000_cost01_classifier_lock/migration.sql
    - src/lib/graph/classifier/lock.ts
  modified:
    - prisma/schema.prisma
    - src/lib/graph/classifier.ts
    - src/lib/graph/classifier/watchdog.ts
    - src/lib/graph/classifier/__tests__/orchestrator.test.ts
    - src/lib/graph/classifier/__tests__/watchdog.test.ts

key-decisions:
  - "Missing-SHA re-pend = DELETE the classifying row (not status reset): default classifyingVersion=1 equals CLASSIFYING_VERSION so a surviving row would never be re-selected; deletion hits the pending query's 'classification IS NULL' branch exactly and decouples recovery from the watchdog"
  - "CLASSIFIER_LOCK_STALE_MS = watchdog WATCHDOG_STALE_MS = 65min so a crashed run's lock self-heals in the same window the watchdog reclaims its stuck rows"
  - "Migration applied via hand-authored CREATE TABLE + `prisma migrate deploy` (dev server on port 6809 stopped to free the WAL lock, then restarted); no bespoke apply-script, consistent with the 21-01 reconciliation"

patterns-established:
  - "Classifier single-flight: acquireClassifierLock first await, releaseClassifierLock in finally (covers throw + cap-blocked early return)"

requirements-completed: [COST-01, COST-02]

coverage:
  - id: D1
    description: "DB-backed single-flight lock: concurrent sync auto-trigger + manual classify on the same repo submit the pending set to Anthropic at most once; loser no-ops, lock released in finally"
    requirement: "COST-01"
    verification:
      - kind: integration
        ref: "src/lib/graph/classifier/__tests__/orchestrator.test.ts#COST-01 single-flight lock — submits the pending set at most once when a sync auto-trigger and a manual classify race the same repo"
        status: pass
    human_judgment: false
  - id: D2
    description: "Watchdog cutoff raised to 65min so a 30-min rate-limit-paused (429-mid-batch) live batch survives; only >65-min classifying rows are deleted"
    requirement: "COST-02"
    verification:
      - kind: integration
        ref: "src/lib/graph/classifier/__tests__/watchdog.test.ts#resetStuckClassifications — does NOT delete a 30-min-old batch paused by rate-limiting (429-mid-batch fixture)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Response-missing SHA row is re-pended directly (row deleted) so the next runClassifier pending query re-selects it, independent of the raised watchdog cutoff"
    requirement: "COST-02"
    verification:
      - kind: integration
        ref: "src/lib/graph/classifier/__tests__/orchestrator.test.ts#COST-02 missing-SHA re-pend — re-pends a commit the python response omitted"
        status: pass
    human_judgment: false

# Metrics
duration: 15min
completed: 2026-07-07
status: complete
---

# Phase 21 Plan 04: Classifier Cost-Safety (Single-Flight Lock + Watchdog) Summary

**A DB-backed ClassifierLock stops the sync auto-trigger and a manual classify from double-spending on Anthropic, and the watchdog cutoff moves 5min -> 65min so a rate-limit-paused batch's paid rows are never deleted — with missing-SHA recovery re-pended directly instead of leaning on the old 5-min window.**

## Performance

- **Duration:** ~15 min
- **Started:** 2026-07-07T20:50Z (approx)
- **Completed:** 2026-07-07T21:01Z
- **Tasks:** 3
- **Files modified:** 7 (2 created, 5 modified)

## Accomplishments
- **COST-01:** Dedicated `ClassifierLock(repoId @id, startedAt)` table + `lock.ts` mirroring `sync/lock.ts` — `runClassifier` acquires the lock as its first await, no-ops if another run holds it, and releases in `finally`. Concurrent sync+classify now submits the pending set exactly once (no ~2x spend / double AIUsage). DB-backed so it survives process restart and holds across the Next.js server + worker thread; a crashed run's lock self-heals via a stale-lock sweep.
- **COST-02:** Watchdog cutoff raised from 5 min to 65 min (`WATCHDOG_STALE_MS`) so a batch p-queue-paused up to ~1hr by a 429 primary-window reset is not deleted mid-flight. The two CONTEXT-mandated fixtures land here: concurrent sync+classify and 429-mid-batch (watchdog interaction).
- **COST-02 defense-in-depth:** The `classifier.ts` missing-SHA path no longer backdates `classifiedAt` by 6 min (which relied on the old 5-min watchdog); it now deletes the classifying row so the next run's pending query (`classification IS NULL`) re-selects it, fully decoupled from the raised cutoff.

## Task Commits

Each task was committed atomically (TDD tasks: test -> feat):

1. **Task 1: ClassifierLock table + lock.ts** - `01b2839` (feat)
2. **Task 2: wire single-flight into runClassifier** - `9e5dfeb` (test, RED) -> `5b13f8e` (feat, GREEN)
3. **Task 3: raise watchdog cutoff + re-pend missing-SHA** - `75973ea` (test, RED) -> `2f0f020` (feat, GREEN)

## Files Created/Modified
- `prisma/schema.prisma` - added `ClassifierLock` model
- `prisma/migrations/20260707160000_cost01_classifier_lock/migration.sql` - hand-authored additive `CREATE TABLE "ClassifierLock"` (reconciled via `migrate deploy`)
- `src/lib/graph/classifier/lock.ts` - `acquireClassifierLock` (self-heal sweep + `findUnique` preflight + `create` in `$transaction`, returns boolean), `releaseClassifierLock` (idempotent `deleteMany`), `CLASSIFIER_LOCK_STALE_MS`
- `src/lib/graph/classifier.ts` - lock acquire/no-op/finally-release wiring; missing-SHA row now deleted (direct re-pend) instead of 6-min backdate
- `src/lib/graph/classifier/watchdog.ts` - `FIVE_MIN_MS` -> `WATCHDOG_STALE_MS` (65min); updated cutoff + docs
- `src/lib/graph/classifier/__tests__/orchestrator.test.ts` - concurrent single-flight fixture + missing-SHA re-pend fixture + per-test lock cleanup
- `src/lib/graph/classifier/__tests__/watchdog.test.ts` - 65-min boundary cases + 30-min-paused-survives (429-mid-batch) fixture

## Decisions Made
- **Re-pend by deletion, not status reset:** `CommitClassification.classifyingVersion` defaults to 1, which equals `CLASSIFYING_VERSION`, so a re-created/updated classifying row would never be re-selected by the pending query's version branch. Deleting the row is the only reset that reliably re-pends (via `classification: { is: null }`) and it decouples recovery from the watchdog entirely.
- **Lock stale window == watchdog window (65min):** a single self-healing window keeps crashed-run lock recovery coherent with stuck-row recovery.
- **`migrate deploy` over `migrate dev`:** consistent with 21-01's reconciled migration history; the dev server (port 6809) was stopped to release the SQLite WAL lock, then restarted after `prisma generate`.

## Deviations from Plan

### Auto-fixed / adjustments

**1. [Rule 3 - Blocking] `if (!locked) return;` needed a typed return value**
- **Found during:** Task 2
- **Issue:** The plan's literal `if (!locked) return;` returns `undefined`, but `runClassifier` is typed `Promise<RunClassifierResult>` — a bare return fails `tsc`.
- **Fix:** Return a zeroed `RunClassifierResult` (`llmBatches: 0`, `reason: "already-running"`), which also lets the test assert the loser did 0 batches.
- **Files modified:** src/lib/graph/classifier.ts
- **Verification:** `tsc --noEmit` exits 0; orchestrator single-flight test green.
- **Committed in:** `5b13f8e`

**2. [Rule 3 - Test hygiene] Test placement + shared-db scoping**
- **Found during:** Tasks 2 & 3
- **Issue:** (a) The missing-SHA re-pend behavior lives in `runClassifier`, so its test needs the orchestrator mocks — it went into `orchestrator.test.ts` (also listed in the plan frontmatter `files_modified`) rather than `watchdog.test.ts`. (b) The shared live `dev.db` retains commits seeded by earlier tests in the file (only classifications are cleared in `beforeEach`), so a strict `toHaveLength(4)` on all repo LLM rows was flaky.
- **Fix:** Scoped the single-flight row assertion to the test's own `sf*` shas; added `classifierLock` cleanup to `beforeEach`.
- **Files modified:** orchestrator.test.ts
- **Verification:** full file + full suite green.
- **Committed in:** `9e5dfeb` / `5b13f8e`

**3. [Scope guard] Reverted an out-of-scope prettier reformat**
- **Found during:** Task 2
- **Issue:** Running `prettier --write` on `classifier.ts` to fix the try/finally indentation reformatted ~350 lines of pre-existing, non-prettier-clean code (trailing commas, re-wraps) unrelated to this plan.
- **Fix:** Reverted the file and re-applied only the minimal lock wiring (26 insertions, 0 deletions). No git hooks enforce formatting in this repo, so the scoped diff is preferred.
- **Impact:** Task 2 diff stays tight and reviewable.

## Acceptance-criteria note (grep false positive)
- Task 3 acceptance criterion `grep -c "5 \* 60 \* 1000\|FIVE_MIN" watchdog.ts == 0` returns **1**, but this is a false positive: the new constant `65 * 60 * 1000` contains the substring `5 * 60 * 1000`. The real intent is satisfied — the `FIVE_MIN_MS` identifier is gone (`grep -c FIVE_MIN` == 0) and `WATCHDOG_STALE_MS = 65 * 60 * 1000` is in place. The 30-min-survives and >65-min-deleted tests prove the raised cutoff behaviorally.

## Issues Encountered
- Dev server held the SQLite WAL lock on port 6809 (STATE 17-01 pitfall). Resolved by stopping the server before `migrate deploy` and restarting it after `prisma generate`.

## User Setup Required
None - no external service configuration required. The `ClassifierLock` migration was applied to `dev.db` during execution; production/other environments apply it via the standard `prisma migrate deploy`.

## Verification
- `npx prisma validate` exits 0; migration reconciled (no bespoke apply-script).
- `npx tsc --noEmit` exits 0.
- Full suite: **281/281 tests green** (60 files), including the two new CONTEXT fixtures.

## Self-Check: PASSED
