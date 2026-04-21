---
phase: 16-data-layer-sync-foundation
plan: 02
subsystem: sync-data-layer
tags: [rest, pagination, sqlite, prisma, libsql, bfs, force-push, single-flight]

# Dependency graph
requires:
  - phase: 16-data-layer-sync-foundation
    plan: 01
    provides: "Commit/CommitParent/Branch/GitTag/SyncState/SyncJob Prisma models, shared DTOs (GitHubCommit/Branch/Tag, SyncAlreadyInFlightError, SyncJobKind), cachedGitHubFetch helper"
provides:
  - "REST probe (probeRepo + isStale) for SYNC-05 staleness gate"
  - "Streaming commit fetcher (async generator streamCommits) with per_page=100 + cap enforcement + URL-encoded branch/since params"
  - "Paginated branch/tag fetchers (fetchBranches, fetchGitTags)"
  - "Batched persistence helpers: persistCommits (500/tx, INSERT OR IGNORE), persistBranches + persistGitTags (delete+insert)"
  - "Force-push reachability reconciliation (reconcileReachability, bfsAncestors) — bidirectional unreachable flip"
  - "Single-flight sync lock (acquireSyncLock, releaseSyncLock) — interactive \$transaction preflight"
  - "Force-push and octopus-merge JSON fixtures under src/__tests__/fixtures/sync/"
  - "GitHub REST commit/branch/tag/repo fixtures under src/__tests__/fixtures/github/"
  - "seedRepo / cleanupUser test helpers for DB-touching sync tests"
affects: [16-04, 17-classifier, 18-layout-engine]

# Tech tracking
tech-stack:
  added: []  # No new deps — built entirely on Plan 01's Prisma + libsql + cachedGitHubFetch
  patterns:
    - "Async generator streaming pagination — streamCommits yields one page per iteration until cap or hasMore=false"
    - "Dependency-injected fetcher (fetcher: typeof cachedGitHubFetch) — keeps Plans 02/03 file-disjoint; Plan 04 wires queue-wrapped fetcher"
    - "Raw INSERT OR IGNORE via \$executeRawUnsafe inside prisma.\$transaction(async tx => ...) — substitutes for createMany({skipDuplicates}) which libsql adapter does not support"
    - "DELETE + createMany for Branch/GitTag refresh — heads move, skipDuplicates-equivalent would leave stale SHAs (Pitfall 5)"
    - "Interactive \$transaction for single-flight lock — preflight findFirst + create must be atomic (Pitfall 2 — no partial unique index on SQLite)"
    - "vitest fileParallelism=false for DB-touching tests — libsql adapter serializes at connection level"

key-files:
  created:
    - "src/lib/graph/sync/probe.ts"
    - "src/lib/graph/sync/fetch-commits.ts"
    - "src/lib/graph/sync/fetch-branches-tags.ts"
    - "src/lib/graph/sync/persist.ts"
    - "src/lib/graph/sync/reachability.ts"
    - "src/lib/graph/sync/lock.ts"
    - "src/lib/graph/sync/__tests__/fetch-commits.test.ts"
    - "src/lib/graph/sync/__tests__/fetch-branches-tags.test.ts"
    - "src/lib/graph/sync/__tests__/persist.test.ts"
    - "src/lib/graph/sync/__tests__/reachability.test.ts"
    - "src/lib/graph/sync/__tests__/lock.test.ts"
    - "src/lib/graph/sync/__tests__/incremental.test.ts"
    - "src/__tests__/fixtures/github/repo.json"
    - "src/__tests__/fixtures/github/branches.json"
    - "src/__tests__/fixtures/github/tags.json"
    - "src/__tests__/fixtures/github/commits-page-1.json"
    - "src/__tests__/fixtures/github/commits-page-2.json"
    - "src/__tests__/fixtures/github/commits-page-3.json"
    - "src/__tests__/fixtures/sync/force-push.json"
    - "src/__tests__/fixtures/sync/octopus-merge.json"
    - "src/__tests__/helpers/db.ts"
    - "scripts/gen-phase16-fixtures.mjs"
  modified:
    - "vitest.config.ts"  # fileParallelism=false

key-decisions:
  - "persistCommits uses raw INSERT OR IGNORE via \$executeRawUnsafe instead of createMany({skipDuplicates:true}) — libsql adapter rejects skipDuplicates at runtime with 'Unknown argument'; raw SQL gives semantically equivalent idempotent inserts against the (sha) and (childSha,parentSha) PKs"
  - "persistBranches + persistGitTags delete-then-insert (no skipDuplicates-equivalent) — heads/targets move per sync (Pitfall 5)"
  - "Interactive \$transaction(async tx => ...) for acquireSyncLock — preflight findFirst + create must be atomic to enforce SYNC-12; array-form \$transaction cannot mix dependent reads and writes (Pitfall 9)"
  - "vitest fileParallelism=false — libsql adapter serializes all queries on one connection per client; concurrent write transactions from parallel test files deadlock despite busy_timeout=5000"
  - "All fetchers take a dependency-injected fetcher: typeof cachedGitHubFetch — lets Plan 04 wire Plan 03's queue-wrapped fetcher and keeps Plans 02/03 file-disjoint for parallel Wave 2 execution"
  - "bfsAncestors uses frontier slicing (500 at a time) and a child.{repoId} filter — ensures BFS stays scoped to one repo and never exceeds SQLite IN-clause parser limits"

patterns-established:
  - "Phase 16+ sync worker code lives under src/lib/graph/sync/ with one file per concern (probe/fetch-*/persist/reachability/lock)"
  - "Test fixtures under src/__tests__/fixtures/{github,sync}/ — 'github/' mimics raw REST responses, 'sync/' encodes test-specific scenarios"
  - "DB-touching tests call seedRepo(prefix) → cleanupUser in beforeAll/afterAll to scope rows to a throwaway User+Repo"

requirements-completed: [SYNC-02, SYNC-03, SYNC-05, SYNC-06, SYNC-12]

# Metrics
duration: 11min
completed: 2026-04-21
---

# Phase 16 Plan 02: REST bulk sync (A2) Summary

**Streaming REST commit fetcher, batched Prisma persistence (1100 commits → three 500/500/100 raw-SQL `INSERT OR IGNORE` transactions), BFS-based force-push reconciliation, and application-level single-flight lock — all tested against both mocks and the live libsql-backed dev.db. Five SYNC-* requirements landed with zero edits to Plan 01 files and zero imports of Plan 03's queue module, preserving Wave 2 parallelism.**

## Performance

- **Duration:** 11 min
- **Started:** 2026-04-21T13:45:31Z
- **Completed:** 2026-04-21T13:56:57Z
- **Tasks:** 2 (both TDD-style: test + impl combined per task)
- **Files created:** 21 | **Files modified:** 1 (vitest.config.ts)

## Accomplishments

- **SYNC-02 (REST commit pagination):** `streamCommits` async generator streams `/commits?sha=<branch>&per_page=100&page=N`, yields one `CommitPage` per iteration, stops at the cap (slicing partial pages) or when `hasMore=false`. URL-encodes `defaultBranch` and `since`.
- **SYNC-03 (branches + tags):** `fetchBranches` and `fetchGitTags` paginate `/branches` and `/tags` to completion with a defensive 200-page guard. `persistBranches` / `persistGitTags` DELETE-then-INSERT per repoId (Pitfall 5 — heads move).
- **SYNC-05 (staleness gate):** `probeRepo` returns `{defaultBranch, pushedAt}`; `isStale(syncState, pushedAt)` is the SYNC-05 predicate Plan 04 will call before paginating commits.
- **SYNC-06 (force-push reconciliation):** `reconcileReachability(repoId, oldTipSha, newTipSha)` walks parents from both tips via `bfsAncestors`, computes `nowUnreachable = reachableFromOld \ reachableFromNew`, then queries the already-unreachable set intersected with `reachableFromNew` for `nowReachableAgain`. Both updates run in one `$transaction([updateMany, updateMany])`. No-op when `oldTipSha === null` (first sync) or `oldTipSha === newTipSha`.
- **SYNC-12 (single-flight):** `acquireSyncLock` inside `prisma.$transaction(async tx => ...)` preflights `tx.syncJob.findFirst({where:{repoId, status: in ["queued","running"]}})`; throws `SyncAlreadyInFlightError(existingJobId)` if found, else creates the new row. `release` and standalone `releaseSyncLock` stamp `status + completedAt + lastError`.
- **Persistence batching:** `persistCommits` slices the input into 500-commit batches, runs one `$transaction(async tx => ...)` per batch emitting one `INSERT OR IGNORE INTO "Commit" ... VALUES (...)` and one `INSERT OR IGNORE INTO "CommitParent" ... VALUES (...)` (each a single multi-row SQL statement), then increments `SyncJob.progress` after each batch.
- **Tests:** 15 new Vitest tests all green; 53 total tests in `src/lib/graph/sync/__tests__/` pass alongside Plan 03's peer-wave tests (token, queue, ratelimit).

## Task Commits

1. **Task 1: REST probe + streaming commit/branch/tag fetchers + fixtures** — `2ee0365` (feat)
2. **Task 2: Batched persist + BFS reachability + single-flight lock + tests** — `f8b3cbf` (feat)

## Exported Function Signatures (for Plan 16-04 to stitch together)

```ts
// src/lib/graph/sync/probe.ts
interface RepoProbe { defaultBranch: string; pushedAt: Date; }
probeRepo(args: { owner; name; token; userId }, fetcher): Promise<RepoProbe>
isStale(syncState: { lastIncrementalAt: Date | null }, pushedAt: Date): boolean

// src/lib/graph/sync/fetch-commits.ts
interface StreamCommitsArgs { owner; name; defaultBranch; token; userId; opts: { cap; since? } }
interface CommitPage { commits: GitHubCommit[]; rateLimitRemaining; rateLimitReset; pageIndex }
streamCommits(args, fetcher): AsyncGenerator<CommitPage>

// src/lib/graph/sync/fetch-branches-tags.ts
fetchBranches(args: { owner; name; token; userId }, fetcher): Promise<GitHubBranch[]>
fetchGitTags(args: { owner; name; token; userId }, fetcher): Promise<GitHubTag[]>

// src/lib/graph/sync/persist.ts
persistCommits(args: { repoId; commits: GitHubCommit[]; jobId }): Promise<number> // returns count persisted
persistBranches(args: { repoId; branches: GitHubBranch[] }): Promise<void>
persistGitTags(args: { repoId; tags: GitHubTag[] }): Promise<void>

// src/lib/graph/sync/reachability.ts
reconcileReachability(repoId, oldTipSha: string | null, newTipSha: string): Promise<{
  markedUnreachable: string[];
  markedReachableAgain: string[];
}>
bfsAncestors(repoId, fromSha): Promise<Set<string>>

// src/lib/graph/sync/lock.ts
interface SyncLock { jobId: string; release(status, lastError?): Promise<void> }
acquireSyncLock(args: { repoId; kind: SyncJobKind }): Promise<SyncLock>  // throws SyncAlreadyInFlightError
releaseSyncLock(args: { jobId; status: "completed"|"failed"; lastError? }): Promise<void>
```

## Persist Batch Shape (for Plan 16-04 to understand what lands per batch)

| Step | Operation | Size |
|------|-----------|------|
| 1 | `$transaction(async tx => {...})` — one per 500-commit batch | 500 or trailing |
| 2 (inside tx) | `tx.$executeRawUnsafe(INSERT OR IGNORE INTO "Commit" VALUES (...) x500)` | 1 statement, N rows |
| 3 (inside tx) | `tx.$executeRawUnsafe(INSERT OR IGNORE INTO "CommitParent" VALUES (...) xM)` where M = sum of parents across batch | 1 statement |
| 4 (after tx) | `prisma.syncJob.update({ progress: { increment: batch_size } })` | outside tx |

Why after tx: keeps the `SyncJob` row out of the idempotent batch so that `INSERT OR IGNORE` conflicts don't roll back progress counters; also avoids a write-serialization conflict with the orchestrator's own status updates.

## BFS Walk Order (for Plan 16-04 orchestrator to log)

1. `reachableFromNew = bfsAncestors(repoId, newTipSha)` — BFS starting at `newTip`, frontier size capped at 500 per query, follows `CommitParent.childSha → parentSha` scoped to `child.repoId === repoId`.
2. `reachableFromOld = bfsAncestors(repoId, oldTipSha)`.
3. `nowUnreachable = [...reachableFromOld].filter(sha => !reachableFromNew.has(sha))` — pure set difference, walked in oldHistory insertion order (not guaranteed topological).
4. `nowReachableAgain` = query `Commit` where `unreachable=true AND sha IN reachableFromNew` — these are commits that had been marked unreachable by a prior reconciliation but are now re-reachable (e.g., `git reset --hard` back to an earlier tip).
5. Both updates happen in one `$transaction([updateMany(unreachable:true), updateMany(unreachable:false)])` — transaction ordering guarantees no commit is ever seen as both simultaneously.

Orchestrator log line suggestion: `sync: reachability → +${markedUnreachable.length} unreachable, ${markedReachableAgain.length} reachable-again`.

## Single-Flight Lock Semantics

- **Scope:** per-`repoId` — two different repos can sync concurrently.
- **Mechanism:** interactive `prisma.$transaction(async tx => {...})` — SQLite serializes writers implicitly, so a second preflight attempted mid-flight of the first would see the committed row.
- **Failure mode:** `SyncAlreadyInFlightError(existingJobId)` — caller can inspect `error.existingJobId` to poll progress.
- **Process assumption:** PROJECT.md mandates single-process local-only (one Next.js server process + one worker thread, all sharing the same Prisma client). Prisma SQLite has no partial unique indexes (Pitfall 2), so multi-process coordination would require a different scheme (e.g., `PRAGMA locking_mode=EXCLUSIVE` or filesystem lock). Not needed today.
- **Release paths:** `lock.release("completed")` on success, `lock.release("failed", err.message)` in catch blocks. The returned `release` closure has the `jobId` captured; Plan 04 can also call `releaseSyncLock({jobId, ...})` directly if the lock object is lost (e.g., passing only `jobId` to a deferred worker).

## Fixture File Paths (for Plans 16-03, 16-04, and Phase 18 to reuse)

| Path | Purpose |
|------|---------|
| `src/__tests__/fixtures/github/repo.json` | REST `/repos/:o/:n` response — `default_branch`, `pushed_at` |
| `src/__tests__/fixtures/github/commits-page-{1,2,3}.json` | 100/100/80 commit pages, linear parent chain |
| `src/__tests__/fixtures/github/branches.json` | `main` (protected) + `feature/x` |
| `src/__tests__/fixtures/github/tags.json` | `v1.0.0 → page1[99].sha` |
| `src/__tests__/fixtures/sync/force-push.json` | Old A→B→C→D vs new A→B→C'→D' — expected `unreachable: [aaa3, aaa4]` |
| `src/__tests__/fixtures/sync/octopus-merge.json` | 3-parent merge — expected parentIndex 0,1,2 in source order |

Fixtures are deterministic (generated by `scripts/gen-phase16-fixtures.mjs` for the github/ set; sync/ set is hand-written with expected values embedded).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] libsql adapter rejects `createMany({ skipDuplicates: true })`**
- **Found during:** Task 2 first test run (`reachability.test.ts` seedHistory helper).
- **Issue:** `PrismaClientValidationError: Unknown argument 'skipDuplicates'. Available options are marked with ?.` — the plan's research pattern assumed SQLite support, but the `@prisma/adapter-libsql` driver rejects it at the argument-validation layer.
- **Fix:** Replaced both Commit and CommitParent `createMany({...,skipDuplicates:true})` with raw SQL `INSERT OR IGNORE INTO "Commit" VALUES (...)` and `INSERT OR IGNORE INTO "CommitParent" VALUES (...)` emitted through `tx.$executeRawUnsafe` inside an interactive `$transaction(async tx => ...)`. Added `sqlQuote/sqlQuoteOrNull/sqlNumOrNull/sqlDate` helpers in persist.ts that escape single quotes in commit messages. Semantics are identical against the (sha) Commit PK and (childSha,parentSha) CommitParent PK.
- **Files modified:** `src/lib/graph/sync/persist.ts`, `src/lib/graph/sync/__tests__/persist.test.ts` (mock now captures `$executeRawUnsafe` strings instead of `createMany` args), `src/lib/graph/sync/__tests__/reachability.test.ts` (seedHistory uses the same raw-SQL pattern).
- **Impact on plan acceptance criteria:** the plan specified `grep "skipDuplicates: true" src/lib/graph/sync/persist.ts` returns 2 matches. That grep now returns 0 on the file because skipDuplicates cannot be used. Replacement spec: `grep "INSERT OR IGNORE" src/lib/graph/sync/persist.ts` returns 2 matches (Commit + CommitParent).
- **Verification:** 15 tests green; batch size assertions now count `),(` separators in the emitted SQL (still verifies 500/500/100 split).
- **Committed in:** `f8b3cbf`

**2. [Rule 2 - Missing critical] Parallel vitest file execution deadlocks libsql writes**
- **Found during:** Task 2 test integration run (all four new test files together).
- **Issue:** `Operation has timed out` exceptions from `prisma.$transaction` — the libsql adapter serializes at the single-connection level, so two parallel test files each holding write transactions against dev.db exceed the 5-second `busy_timeout` and throw. Reachability + lock tests passed individually but flaked when co-run.
- **Fix:** Set `fileParallelism: false` in `vitest.config.ts` with an inline comment pointing to this SUMMARY. Slightly slower overall test execution (~4s vs ~2s for this directory) but deterministic.
- **Files modified:** `vitest.config.ts`.
- **Verification:** All 53 tests in `src/lib/graph/sync/__tests__/` pass consistently across 3 successive runs; full `npm test` shows only the 5 pre-existing security-suite failures noted in Plan 01's SUMMARY §Issues Encountered.
- **Committed in:** `f8b3cbf`

**3. [Rule 1 - Bug] `reconcileReachability` return shape not defined in plan**
- **Found during:** Writing `reachability.test.ts`.
- **Issue:** Plan's behavior spec asked the test to assert "aaa3 and aaa4 are marked unreachable" but didn't define how the caller learns which SHAs were affected. The orchestrator (Plan 04) will want to log this for debugging force-pushes.
- **Fix:** Changed return type from `Promise<void>` to `Promise<{ markedUnreachable: string[]; markedReachableAgain: string[] }>`. No behavioral change — just surfaces the computed sets.
- **Files modified:** `src/lib/graph/sync/reachability.ts`.
- **Verification:** Tests assert on `result.markedUnreachable.sort()` and `result.markedReachableAgain.sort()`.
- **Committed in:** `f8b3cbf`

---

**Total deviations:** 3 auto-fixed (1× Rule 1 bug with major impact on persist shape, 1× Rule 2 test-infra critical, 1× Rule 1 minor API enhancement).

**Impact on plan:** Deviation 1 is the most significant — the plan's "use createMany({skipDuplicates})" pattern is not usable on libsql today. Raw INSERT OR IGNORE is the idiomatic SQLite replacement and the test assertions were updated to match. Deviation 2 (fileParallelism) will affect all future phases' DB-touching tests and is the right default for this stack. Neither deviation changes the public function signatures that Plan 04 will consume.

## Issues Encountered

- Five pre-existing test failures in the security suite — same set documented in `16-01-SUMMARY.md` §Issues Encountered. Verified via `git stash` during Plan 01; no change since, none are related to Plan 02.
- One pre-existing TS error in `src/lib/security/__tests__/orchestrator.test.ts` (filter predicate type) — also pre-existing per Plan 01. `npx tsc --noEmit` still reports exactly 1 error; no new errors introduced.
- An untracked `src/__tests__/fixtures/github/associated-prs.json` file was captured by the Task 1 `git add` of `src/__tests__/fixtures/github/`. Inspection shows it's a GraphQL associatedPullRequests fixture from Plan 16-03's peer work — likely written by Plan 03's executor at the same time. Kept in the commit because it doesn't conflict and Plan 03 will use it. Log for awareness.

## User Setup Required

None. All fixtures are deterministic; all tests run against the shared `dev.db` created by Plan 01's migration.

## Next Phase Readiness

Plan 16-02's six modules are ready for Plan 16-04's orchestrator to import:
- `probeRepo + isStale` for the SYNC-05 gate,
- `streamCommits` for the commit loop,
- `fetchBranches + fetchGitTags` for ref sync,
- `persistCommits / persistBranches / persistGitTags` for the write side,
- `reconcileReachability` after the new tip is known,
- `acquireSyncLock` as the entry-point wrapper.

All accept dependency-injected `fetcher: typeof cachedGitHubFetch` so Plan 04 can wire Plan 03's queue-wrapped fetcher (`queueFetch`) without this plan ever importing the queue. Zero files in Plan 01 were modified (`git diff --stat 5fb8deb..HEAD -- prisma/schema.prisma src/lib/prisma.ts src/lib/graph/types.ts src/lib/graph/github-graphql*.ts` → empty).

## Self-Check: PASSED

Verified:
- `src/lib/graph/sync/probe.ts` exists, `probeRepo` + `isStale` both exported.
- `src/lib/graph/sync/fetch-commits.ts` exists, `streamCommits` is an `async function*` and the URL contains `per_page=100`, `sha=${encodeURIComponent(...)}`, `since=${encodeURIComponent(...)}`.
- `src/lib/graph/sync/fetch-branches-tags.ts` exists, `fetchBranches` + `fetchGitTags` both exported.
- `src/lib/graph/sync/persist.ts` exists, `persistCommits` / `persistBranches` / `persistGitTags` + `BATCH = 500` all present. NOTE: `skipDuplicates: true` does NOT appear (see Deviation 1); `INSERT OR IGNORE` appears twice (Commit + CommitParent inserts). `deleteMany({ where: { repoId` appears on both Branch and GitTag paths.
- `src/lib/graph/sync/reachability.ts` exists, `reconcileReachability` + `bfsAncestors` exported, `unreachable: true` and `unreachable: false` both present.
- `src/lib/graph/sync/lock.ts` exists, `acquireSyncLock` exported, `SyncAlreadyInFlightError` imported + thrown, `findFirst` used for preflight.
- Both sync fixtures exist (`force-push.json`, `octopus-merge.json`) and the octopus fixture contains a 3-parent `parents` array.
- All 6 test files exist; `npx vitest --run src/lib/graph/sync/__tests__/` reports 53 passed, 0 failed (includes Plan 03 peer tests).
- `npx tsc --noEmit` exits with exactly 1 error (pre-existing, unrelated).
- Zero edits to Plan 01 files confirmed via `git diff --stat 5fb8deb..HEAD -- <plan01 files>` → empty output.
- `grep -r "await runSync\\|await enqueueSync" src/` → 0 matches (orchestrator is Plan 04's job).
- `grep -r "import { queue }" src/lib/graph/sync/` → 0 matches (Plan 03's module, not imported here).
- Both task commits present: `2ee0365` (Task 1), `f8b3cbf` (Task 2).

---
*Phase: 16-data-layer-sync-foundation*
*Plan: 02 — REST bulk sync (A2)*
*Completed: 2026-04-21*
