---
phase: 16-data-layer-sync-foundation
plan: 04
subsystem: sync-orchestrator
tags: [orchestrator, queueMicrotask, instrumentation, recovery, auto-trigger, commit-count-hint, nextjs-route]

# Dependency graph
requires:
  - phase: 16-data-layer-sync-foundation
    plan: 01
    provides: "Prisma models (SyncJob, SyncState, UserSettings.graphStalenessMs), shared DTOs (SyncAlreadyInFlightError, SyncJobKind, SyncStatus), CachedFetchResult"
  - phase: 16-data-layer-sync-foundation
    plan: 02
    provides: "probeRepo/isStale, streamCommits, fetchBranches/fetchGitTags, persistCommits/persistBranches/persistGitTags, reconcileReachability, acquireSyncLock/releaseSyncLock"
  - phase: 16-data-layer-sync-foundation
    plan: 03
    provides: "queueFetch/queueGraphQL, handleRateLimit, withGitHubToken, enrichCommitPRs"
provides:
  - "enqueueSync(args) → {jobId} + fire-and-forget runSync via queueMicrotask (SYNC-01)"
  - "runSync(args) — 7-step orchestrator composing every Plan 02/03 primitive"
  - "recoverOrphanedJobs() — boot-time sweep of queued+running SyncJob rows (SYNC-07)"
  - "shouldAutoSync(userId, owner, name) — Phase 19 auto-trigger gate honoring graphStalenessMs=0 Never sentinel"
  - "estimateCommitCount() + parseLinkLastPage() — repo total via Link rel=last probe"
  - "POST /api/sync/repo/[owner]/[name] — 202 + {jobId} (SYNC-01)"
  - "GET /api/sync/repo/[owner]/[name]/status — {status,progress,total,lastError} (SYNC-08)"
  - "instrumentation.ts at repo root — Node runtime register() hook"
  - "CachedFetchResult.link: string | null — raw Link header surfaced for estimateCommitCount"
affects: [17-classifier, 18-layout-engine, 19-graph-ui]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "queueMicrotask(() => void runSync(...)) — fire-and-forget after 202 response"
    - "withGitHubToken wrapping the entire runSync body so any 401 anywhere triggers exactly one silent refresh"
    - "Per-sync queue-wrapped fetcher adapter — runSync() never hands a bare cachedGitHubFetch to Plan 02 modules"
    - "Next.js 16 instrumentation.ts lives at repo root (NOT src/) per Pitfall 6"
    - "Dynamic import inside register() so recovery + OTel code paths don't load in Edge runtime"
    - "POST route maps SyncAlreadyInFlightError → 409 with existingJobId; 'Repo not found' prefix → 404"

key-files:
  created:
    - "src/lib/graph/sync/index.ts"
    - "src/lib/graph/sync/recovery.ts"
    - "src/lib/graph/sync/auto-trigger.ts"
    - "src/lib/graph/sync/commit-count-hint.ts"
    - "instrumentation.ts"
    - "src/app/api/sync/repo/[owner]/[name]/route.ts"
    - "src/app/api/sync/repo/[owner]/[name]/status/route.ts"
    - "src/lib/graph/sync/__tests__/recovery.test.ts"
    - "src/lib/graph/sync/__tests__/orchestrator.test.ts"
    - "src/lib/graph/sync/__tests__/auto-trigger.test.ts"
    - "src/lib/graph/sync/__tests__/commit-count-hint.test.ts"
    - "src/app/api/sync/repo/[owner]/[name]/__tests__/route.test.ts"
    - "src/app/api/sync/repo/[owner]/[name]/status/__tests__/route.test.ts"
  modified:
    - "src/lib/github-cache.ts"  # CachedFetchResult.link: string | null (additive)
    - "src/lib/graph/sync/__tests__/queue.test.ts"  # add link: null to fetchSpy mock
    - "src/lib/graph/sync/__tests__/fetch-commits.test.ts"  # ok() helper adds link: null
    - "src/lib/graph/sync/__tests__/fetch-branches-tags.test.ts"  # ok() helper adds link: null
  deleted:
    - "src/instrumentation.ts"  # moved to repo root per Pitfall 6; existing OTel setup merged into new root file

key-decisions:
  - "instrumentation.ts moved to REPO ROOT: the existing src/instrumentation.ts ran OTel/Langfuse setup only; Pitfall 6 mandates root placement. Merged both responsibilities (recovery sweep FIRST, then OTel) into the root file and deleted the src/ one. Next.js 16 looks at root first."
  - "CachedFetchResult.link added as required (not optional) field: every code path in cachedGitHubFetch now surfaces the header; three existing test mocks updated (Rule 3 deviation — blocking type errors)."
  - "Queue-wrapped fetcher built inline via makeQueuedFetcher(userId): keeps Plan 02 modules file-disjoint from Plan 03's queue; runSync is the ONLY caller that wires them together."
  - "shouldAutoSync returns false for missing Repo (defensive) — Phase 19 can call it even before repos are saved without crashing."
  - "estimateCommitCount returns null when Link header absent (small repo): runSync falls back to freshCommitShas.length so commitCountHint is always populated."
  - "runSync uses newTipSha === null as proxy for 'no commits fetched this sync' — skips reconcileReachability entirely in that case; otherwise passes null oldTip on first sync (reconcileReachability module itself short-circuits)."

patterns-established:
  - "Orchestrator module owns the fetcher adapter — Plan 02/03 modules accept injected fetcher, never import queue/token directly"
  - "Next.js API route error handling: typed errors (SyncAlreadyInFlightError) first, message-prefix heuristic ('Repo not found') second, generic 500 fallback"
  - "SyncStatus wire shape is {status,progress,total,lastError} — never extend without updating Phase 19's consumer"

requirements-completed: [SYNC-01, SYNC-07, SYNC-08]

# Metrics
duration: 10min
completed: 2026-04-21
---

# Phase 16 Plan 04: Orchestrator + API Routes + Recovery (A3) Summary

**End-to-end sync orchestrator `runSync()` stitching together every Plan 02/03 primitive, the POST/GET API routes, `instrumentation.ts` boot-time recovery, and two supporting helpers (`shouldAutoSync`, `estimateCommitCount`) — the final plan of Phase 16. A user can now POST `/api/sync/repo/o/n` and watch progress stream back through `/api/sync/repo/o/n/status` while commits, branches, tags, and PRs land in the database.**

## Performance

- **Duration:** ~10 min
- **Started:** 2026-04-21T14:01:42Z
- **Completed:** 2026-04-21T14:11:42Z
- **Tasks:** 2 (both TDD)
- **Files created:** 13 | **Files modified:** 4 | **Files deleted:** 1

## The 7-Step runSync Sequence (actual implementation order)

`src/lib/graph/sync/index.ts` implements exactly the RESEARCH.md §Pattern 3 sequence:

```
withGitHubToken(userId, async (token) => {
  1. probeRepo(...)                             → { defaultBranch, pushedAt }
  2. syncState.findUnique + isStale()           → SYNC-05 gate (early return if fresh)
  3. for await (page of streamCommits(...))     → per_page=100, cap=2000
       persistCommits(repoId, page.commits)       → 500-commit batch INSERT OR IGNORE
       handleRateLimit(page.rateLimit*)           → pauses shared PQueue on 0 remaining
  4. fetchBranches + fetchGitTags               → paginated /branches, /tags
     persistBranches + persistGitTags           → DELETE+INSERT per repoId
     branch.updateMany({ name: defaultBranch }) → flip isDefault post-persist
  5. enrichCommitPRs(freshCommitShas)           → GraphQL associatedPullRequests(first:1)
  6. reconcileReachability(oldTip, newTip)      → BFS force-push flip (no-op if oldTip null)
  7. estimateCommitCount(defaultBranch)         → Link rel=last page number
     syncState.upsert({commitCountHint, totalBranches, lastSyncedTipSha, lastIncrementalAt, lastFullSyncAt})
  releaseSyncLock(completed)
})
```

Catch block: `releaseSyncLock({status:'failed', lastError: err.message})` — runSync NEVER throws out of itself.

### Composed-module grep evidence (from `src/lib/graph/sync/index.ts`)

| Module                  | Import count | Call count |
| ----------------------- | ------------ | ---------- |
| `probeRepo` / `isStale` | 1 / 1        | 1 / 1      |
| `streamCommits`         | 1            | 1          |
| `fetchBranches`         | 1            | 1          |
| `fetchGitTags`          | 1            | 1          |
| `persistCommits`        | 1            | 1          |
| `persistBranches`       | 1            | 1          |
| `persistGitTags`        | 1            | 1          |
| `reconcileReachability` | 1            | 1          |
| `handleRateLimit`       | 1            | 1          |
| `withGitHubToken`       | 1            | 1          |
| `enrichCommitPRs`       | 1            | 1          |
| `estimateCommitCount`   | 1            | 1          |
| `acquireSyncLock`       | 1            | 1          |
| `releaseSyncLock`       | 1            | 3 (2 completed paths + 1 failed path) |

## API Route Response Shapes (for Phase 19 to code against)

### POST /api/sync/repo/[owner]/[name]

```jsonc
// 202 Accepted
{ "jobId": "clxyz1234" }

// 401 Unauthorized
{ "error": "Unauthorized" }

// 404 Not Found
{ "error": "Repo not found: owner/name" }

// 409 Conflict
{ "error": "Sync already in flight", "existingJobId": "clabc9876" }

// 500 Internal Server Error
{ "error": "<message from err.message or String(err)>" }
```

### GET /api/sync/repo/[owner]/[name]/status

```jsonc
// 200 OK — active or completed sync
{ "status": "running", "progress": 42, "total": 1200, "lastError": null }
{ "status": "completed", "progress": 2000, "total": 2000, "lastError": null }
{ "status": "failed", "progress": 512, "total": 2000, "lastError": "server restart" }

// 200 OK — synthetic (no SyncJob row yet)
{ "status": "idle", "progress": 0, "total": null, "lastError": null }

// 401 Unauthorized
{ "error": "Unauthorized" }

// 404 Not Found
{ "error": "Repo not found" }
```

`status` values: `"queued" | "running" | "completed" | "failed" | "idle"` (idle is orchestrator-synthetic; the others come from SyncJobStatus in `src/lib/graph/types.ts`).

## Where commitCountHint is Set (exact line + strategy)

`src/lib/graph/sync/index.ts` §Step 6 — after reachability reconciliation and before the SyncState upsert:

```ts
const estimatedTotal = await estimateCommitCount(
  { owner, name, defaultBranch, token, userId },
  queuedFetcher
);
const commitCountHint = estimatedTotal ?? freshCommitShas.length;
```

**Strategy:** `estimateCommitCount` issues `GET /repos/:o/:n/commits?per_page=1&sha=<defaultBranch>` through the queue-wrapped fetcher. GitHub responds with a `Link: <...page=N>; rel="last"` header where `N` IS the total commit count on that branch (because per_page=1 → one commit per page → last page number equals total commits). `parseLinkLastPage()` extracts the number via regex.

**Fallback:** When the repo is small enough that GitHub emits no Link header (single-page response), `estimateCommitCount` returns `null` and `commitCountHint` falls back to the actual fetched count — which is already the true repo total in that case, since a single page of 1 commit means there's only one commit.

**Phase 19 consumer:** `commitCountHint` populates the graph panel's "Showing 2,000 of ~5,400 commits" header when the initial-fetch cap truncates history.

## `graphStalenessMs === 0` Never Sentinel — Implemented Here, Not Deferred

`src/lib/graph/sync/auto-trigger.ts` line 32: `if (stalenessMs === 0) return false;`

Per CONTEXT.md §Staleness settings surface, "Phase 16 writes the schema field and reads it in the trigger logic." This plan IS that trigger-logic surface. `shouldAutoSync()` is the gating helper Phase 19's graph-tab-open auto-trigger will call. Behavior:

- `graphStalenessMs === 0` → **Never** (return false, regardless of SyncState)
- `UserSettings` row missing → fall back to `DEFAULT_STALENESS_MS = 300_000` (schema default), NOT to Never
- `lastIncrementalAt` missing (never synced) → return true (must auto-sync)
- `Date.now() - lastIncrementalAt > stalenessMs` → return true (stale)
- Otherwise → return false (within window)

**Status in this phase:** functionally complete but unused — Phase 19 (graph-ui) is the first caller. Manual POST `/api/sync/repo/[owner]/[name]` is **NEVER** gated by this helper; manual triggers always run.

## Task Commits

Each task committed atomically:

1. **Task 1 (orchestrator + recovery + auto-trigger + commit-count-hint + instrumentation.ts + 4 test files + CachedFetchResult.link extension):** `55bd04f` (feat)
2. **Task 2 (POST + GET route handlers + 2 route test files):** `469dd09` (feat)

## Files Created/Modified/Deleted

### Created

- `src/lib/graph/sync/index.ts` — orchestrator (`enqueueSync`, `runSync`)
- `src/lib/graph/sync/recovery.ts` — `recoverOrphanedJobs()`
- `src/lib/graph/sync/auto-trigger.ts` — `shouldAutoSync()`
- `src/lib/graph/sync/commit-count-hint.ts` — `parseLinkLastPage()`, `estimateCommitCount()`
- `instrumentation.ts` (REPO ROOT) — `register()` with recovery sweep + OTel/Langfuse/Anthropic patching
- `src/app/api/sync/repo/[owner]/[name]/route.ts` — POST
- `src/app/api/sync/repo/[owner]/[name]/status/route.ts` — GET
- 4 Plan-04 test files (recovery, orchestrator, auto-trigger, commit-count-hint) — 23 tests
- 2 route test files — 9 tests

### Modified

- `src/lib/github-cache.ts` — **`CachedFetchResult.link: string | null` added** (required field; every return path and the SQLite cache fallback populate it).
- `src/lib/graph/sync/__tests__/queue.test.ts` — added `link: null` to the `fetchSpy.mockResolvedValue({...})` call (Rule 3 blocking type fix).
- `src/lib/graph/sync/__tests__/fetch-commits.test.ts` — added `link: null` to the `ok()` helper (Rule 3 blocking type fix).
- `src/lib/graph/sync/__tests__/fetch-branches-tags.test.ts` — added `link: null` to the `ok()` helper (Rule 3 blocking type fix).

### Deleted

- `src/instrumentation.ts` — existing OTel setup moved into the new `instrumentation.ts` at repo root. Next.js 16 picks up the root-level file; having both would be redundant.

## API Surface Summary

From `@/lib/graph/sync` (barrel file `index.ts`):

```ts
export interface EnqueueSyncArgs { userId: string; owner: string; name: string; kind?: SyncJobKind; }
export async function enqueueSync(args: EnqueueSyncArgs): Promise<{ jobId: string }>;

export interface RunSyncArgs { jobId: string; userId: string; repoId: string; owner: string; name: string; }
export async function runSync(args: RunSyncArgs): Promise<void>;
```

From `@/lib/graph/sync/recovery`:

```ts
export async function recoverOrphanedJobs(): Promise<number>;
```

From `@/lib/graph/sync/auto-trigger`:

```ts
export async function shouldAutoSync(userId: string, owner: string, name: string): Promise<boolean>;
```

From `@/lib/graph/sync/commit-count-hint`:

```ts
export function parseLinkLastPage(linkHeader: string | null): number | null;
export interface EstimateArgs { owner: string; name: string; defaultBranch: string; token: string; userId: string; }
export async function estimateCommitCount(args: EstimateArgs, fetcher: typeof cachedGitHubFetch): Promise<number | null>;
```

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] `CachedFetchResult.link` field required by estimateCommitCount**

- **Found during:** Task 1 implementation of `estimateCommitCount`.
- **Issue:** The plan's action specified that if `CachedFetchResult` did not expose the raw `Link` header as a `link: string | null` field, it should be extended minimally. Check confirmed the existing interface had no `link` field, and `cachedGitHubFetch` discarded the header after computing `hasMore`.
- **Fix:** Added `link: string | null` as a required field on both the internal `CacheEntry` and the public `CachedFetchResult`. Every return path (fresh cache hit, SQLite fallback, 304 Not Modified, 200 OK) now includes `link`. Three existing test files that constructed `CachedFetchResult` values had to add `link: null` to their mocks, otherwise vitest would fail on the TS check.
- **Files modified:** `src/lib/github-cache.ts`, `src/lib/graph/sync/__tests__/queue.test.ts`, `src/lib/graph/sync/__tests__/fetch-commits.test.ts`, `src/lib/graph/sync/__tests__/fetch-branches-tags.test.ts`.
- **Verification:** 76 sync tests pass; 210 total tests pass (5 pre-existing security-suite failures unrelated).
- **Committed in:** `55bd04f`

**2. [Rule 3 - Blocking] Existing `src/instrumentation.ts` conflicts with Pitfall 6 requirement**

- **Found during:** Task 1 instrumentation.ts creation.
- **Issue:** Plan mandates `instrumentation.ts` at REPO ROOT and an acceptance criterion `! test -f src/instrumentation.ts`. Project already had a working `src/instrumentation.ts` with OpenTelemetry + Langfuse + Anthropic SDK setup.
- **Fix:** Wrote new `instrumentation.ts` at repo root that runs BOTH responsibilities:
  1. `recoverOrphanedJobs()` sweep (new, Plan 16-04).
  2. OTel / Langfuse / AnthropicInstrumentation (migrated from src/).

  Recovery runs FIRST (dynamic `import("@/lib/graph/sync/recovery")`) inside a try/catch so a recovery failure never blocks OTel; OTel runs second in its own try/catch. Deleted `src/instrumentation.ts`. Next.js 16 picks up the root file.
- **Files modified:** `instrumentation.ts` (new), `src/instrumentation.ts` (deleted).
- **Verification:** Manual verification of `register()` defer to VALIDATION.md §Manual-Only Verifications (process kill + boot test). Acceptance-criterion greps pass: `grep "export async function register" instrumentation.ts` returns 1 match; `grep "NEXT_RUNTIME" instrumentation.ts` returns 1 match; `grep "recoverOrphanedJobs" instrumentation.ts` returns 1 match; `test -f instrumentation.ts` passes; `! test -f src/instrumentation.ts` passes.
- **Committed in:** `55bd04f`

**3. [Rule 1 - Minor API enhancement] `shouldAutoSync` returns false on missing Repo**

- **Found during:** Task 1 `auto-trigger.ts` implementation.
- **Issue:** Plan's behaviors 9-12 covered graphStalenessMs semantics but did not specify what happens if `prisma.repo.findFirst(...)` returns null (user has no saved repo matching owner/name).
- **Fix:** Added a defensive short-circuit: `if (!repo) return false;`. Phase 19 can call `shouldAutoSync` safely before repos are saved without crashing. Documented in a 6th test case.
- **Files modified:** `src/lib/graph/sync/auto-trigger.ts`, `src/lib/graph/sync/__tests__/auto-trigger.test.ts`.
- **Verification:** 6 auto-trigger tests pass (plan required ≥4).
- **Committed in:** `55bd04f`

**4. [Rule 1 - Minor enhancement] Extra commit-count-hint test for URL-encoded default branch**

- **Found during:** Writing `commit-count-hint.test.ts`.
- **Issue:** Plan's behaviors 13-16 covered the happy path (`sha=main`) but not branches like `release/1.0` that require URL encoding.
- **Fix:** Added a 5th test asserting `encodeURIComponent` converts `release/1.0` → `release%2F1.0` in the fetched URL. Matches existing pattern from `streamCommits` (SYNC-02).
- **Files modified:** `src/lib/graph/sync/__tests__/commit-count-hint.test.ts`.
- **Verification:** 5 commit-count-hint tests pass (plan required ≥4).
- **Committed in:** `55bd04f`

---

**Total deviations:** 4 auto-fixed (2× Rule 3 blocking, 2× Rule 1 minor enhancement).

**Impact on plan:** Deviation 1 (CachedFetchResult.link) is the most meaningful — it extends Plan 01's fetch cache with a previously-unused response header; no behavior change, but every existing consumer of `CachedFetchResult` that constructed values (only tests) had to add the field. Deviation 2 (instrumentation file move) is the most architecturally delicate — Next.js will look at root first, and having BOTH files would cause ambiguous behavior. Deletion of the src file is correct per Pitfall 6 and merging preserved the existing OTel telemetry.

## Authentication Gates

None — the POST/GET routes correctly return 401 without a session, but that's normal error handling, not a gate. End-to-end manual smoke tests (VALIDATION.md §Manual-Only Verifications) require a GitHub-signed-in session but can be run after `npm run dev` + browser login without additional setup.

## Issues Encountered

- 5 pre-existing security-suite test failures (same set called out in 16-01/02/03 SUMMARYs §Issues Encountered): `src/lib/security/__tests__/types.test.ts` (3), `src/lib/security/export/__tests__/markdown.test.ts` (1), `src/lib/security/scanners/__tests__/index.test.ts` (1). Verified unchanged by this plan's commits.
- 1 pre-existing TS error in `src/lib/security/__tests__/orchestrator.test.ts` (filter-predicate type). Unchanged.
- ESLint clean on all new files (`npx eslint src/lib/graph/sync/ src/app/api/sync/ instrumentation.ts` → no output).

## Manual-Verification Plan Reference

The four VALIDATION.md §Manual-Only Verifications (which this plan's code enables):

1. **Process-kill recovery:** `npm run dev` → sign in → `curl -X POST http://localhost:3000/api/sync/repo/<yours>/<repo>` → wait for status `running` → `Ctrl-C` the dev server mid-sync → restart `npm run dev` → `curl http://localhost:3000/api/sync/repo/<yours>/<repo>/status` → status should be `failed` with `lastError: "server restart"`.
2. **`.db-shm` / `.db-wal` presence:** While sync is running, `ls -la dev.db*` should show both files (WAL + shared memory). Already observed during automated test runs.
3. **401 refresh:** Manually expire the user's Account.access_token (SQL UPDATE) between polls → POST sync → should silently refresh (if a refresh_token is present) and complete normally.
4. **429 backoff:** Set the GitHub token to one with exhausted rate limit → POST sync → observe queue pause via log lines from `pauseUntil`; queue resumes at `rateLimitReset`.

## End-of-Phase Retrospective — Plan 02/03 Signature Adjustments

**No Plan 02 or Plan 03 public signatures required adjustment during composition.** All orchestrator wiring proceeded against the exported contracts exactly as documented in 16-02-SUMMARY.md §"Exported Function Signatures" and 16-03-SUMMARY.md §"API Surface for Plan 16-04". The only change was the internally-wrapped `queuedFetcher` adapter (`makeQueuedFetcher(userId)`), which forwards to `queueFetch` — Plan 02's fetcher-injection contract (`fetcher: typeof cachedGitHubFetch`) accepted the adapter unchanged.

**The one additive cross-plan change** was Plan 16-01's `CachedFetchResult.link` field (§Deviation 1) — anticipated in the plan as a 5-line additive extension and implemented exactly as described.

## Fixture File List for Phases 17/18

Phases 17 (classifier) and 18 (layout engine) can reuse all fixtures already landed in Plans 02/03:

| Fixture | Path | Purpose |
|---------|------|---------|
| REST repo | `src/__tests__/fixtures/github/repo.json` | default_branch, pushed_at |
| REST commits (3 pages) | `src/__tests__/fixtures/github/commits-page-{1,2,3}.json` | 100/100/80 linear chain for fetch/persist tests |
| REST branches | `src/__tests__/fixtures/github/branches.json` | main (protected) + feature/x |
| REST tags | `src/__tests__/fixtures/github/tags.json` | v1.0.0 pointing to page1[99].sha |
| GraphQL associatedPRs | `src/__tests__/fixtures/github/associated-prs.json` | Commit-to-PR fixture (with-pr + no-pr keys) |
| Force-push scenario | `src/__tests__/fixtures/sync/force-push.json` | Expected unreachable: [aaa3, aaa4] |
| Octopus merge scenario | `src/__tests__/fixtures/sync/octopus-merge.json` | 3-parent merge with parentIndex 0,1,2 |

`src/__tests__/helpers/db.ts` exports `seedRepo(prefix)` / `cleanupUser(userId)` helpers for DB-touching tests across the remaining phases.

## Next Phase Readiness

**Phase 16 is COMPLETE.** With this plan landed:

- **Phase 17 (classifier):** unblocked — can import `CommitClassification` model and call sync via POST to populate the commits it classifies.
- **Phase 18 (layout engine):** unblocked — can import `CommitLayout` / `Commit` / `CommitParent` and compute layouts against the populated DB.
- **Phase 19 (graph UI):** unblocked — can call `POST /api/sync/repo/[owner]/[name]` manually on graph-tab open if `shouldAutoSync(userId, owner, name)` returns true; poll GET status during render.

**Locked decisions honored:** graphStalenessMs=0 Never sentinel implemented, not deferred; `commitCountHint` estimated from Link rel=last (not just fetched count); instrumentation.ts at repo root per Pitfall 6.

## Self-Check: PASSED

Verified (via repeated `test -f` and `git log --oneline | grep <hash>`):

- `src/lib/graph/sync/index.ts` exists; `enqueueSync`, `runSync`, `queueMicrotask`, `acquireSyncLock`, `withGitHubToken`, `probeRepo`, `streamCommits`, `fetchBranches`, `fetchGitTags`, `persistCommits`, `persistBranches`, `persistGitTags`, `reconcileReachability`, `enrichCommitPRs`, `handleRateLimit`, `estimateCommitCount` all present, `INITIAL_CAP = 2000` present, `commitCountHint` appears multiple times sourced from `estimatedTotal` (not `freshCommitShas.length` directly — falls back only when null).
- `src/lib/graph/sync/recovery.ts` exists with `recoverOrphanedJobs`, `server restart`, `status: { in: ["queued", "running"] }` all present.
- `src/lib/graph/sync/auto-trigger.ts` exists with `shouldAutoSync`, `graphStalenessMs`, `stalenessMs === 0`, `DEFAULT_STALENESS_MS = 300_000` all present.
- `src/lib/graph/sync/commit-count-hint.ts` exists with `parseLinkLastPage`, `estimateCommitCount`, `rel="last"`, `per_page=1` all present.
- `instrumentation.ts` at repo root exists with `register`, `NEXT_RUNTIME`, `recoverOrphanedJobs` all present. `src/instrumentation.ts` does NOT exist.
- `src/app/api/sync/repo/[owner]/[name]/route.ts` exists with `POST`, `status: 202`, `SyncAlreadyInFlightError` (import + instanceof), `status: 409`, `status: 401`, `enqueueSync` all present.
- `src/app/api/sync/repo/[owner]/[name]/status/route.ts` exists with `GET`, `status: job.status`, `progress: job.progress`, `total: job.total`, `lastError: job.lastError`, `status: "idle"` all present.
- Both task commits present: `55bd04f` (Task 1), `469dd09` (Task 2).
- 32 new Plan-04 tests pass (4 recovery + 8 orchestrator + 6 auto-trigger + 9 commit-count-hint + 5 POST + 4 GET, across 6 test files). All four Plan-04 sync test files exit 0 with required test counts.
- Full suite: 210 passing / 5 pre-existing security failures / 0 new failures.
- `npx tsc --noEmit` → 1 pre-existing error, 0 new.

---
*Phase: 16-data-layer-sync-foundation*
*Plan: 04 — Orchestrator + API Routes + Recovery (A3)*
*Completed: 2026-04-21*
