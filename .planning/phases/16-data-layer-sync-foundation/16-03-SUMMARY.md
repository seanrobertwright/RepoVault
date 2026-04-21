---
phase: 16-data-layer-sync-foundation
plan: 03
subsystem: sync
tags: [p-queue, rate-limit, oauth, graphql, pr-enrichment, prisma]

# Dependency graph
requires:
  - phase: 16-data-layer-sync-foundation
    plan: 01
    provides: "cachedGitHubGraphQL, shared DTOs (PullRequestNode, GitHubUnauthorizedError, GitHubRateLimitedError), p-queue dependency, PullRequest + PullRequestCommit + Account models"
provides:
  - "Shared PQueue singleton (concurrency: 4) capping REST + GraphQL calls together (SYNC-11)"
  - "queueFetch / queueGraphQL wrappers that run cache helpers through the queue"
  - "pauseUntil(resetAtMs) drain-and-resume helper for 429/budget-exhaust backoff"
  - "handleRateLimit (epoch seconds) + handleGraphQLRateLimit (epoch ms) detectors (SYNC-10)"
  - "parseRetryAfterMs (delta-seconds or HTTP-date) + isRateLimited type-guard"
  - "withGitHubToken(userId, fn) silent 401 refresh wrapper (SYNC-09)"
  - "refreshGitHubToken(refreshToken) OAuth POST helper"
  - "enrichCommitPRs({ repoId, owner, name, commitShas, token, userId }) GraphQL per-commit PR enricher (SYNC-04)"
  - "COMMIT_PR_QUERY named export with mandatory rateLimit block for cache-hit debugging"
affects: [16-04]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Module-scoped PQueue({ concurrency: 4 }) as singleton — do NOT instantiate elsewhere (grep enforces 1 match)"
    - "pauseUntil is no-op when already paused — callers invoke unconditionally"
    - "GraphQL queries pass through cachedGitHubGraphQL only (never raw client) so rate-limit body field is captured"
    - "Per-commit GraphQL enrichment: one query per SHA, first:1 associatedPullRequests, UPDATED_AT DESC ordering"
    - "Prisma compound-key where clauses use Prisma's default underscore naming: repoId_number, prId_commitSha"

key-files:
  created:
    - "src/lib/graph/sync/queue.ts"
    - "src/lib/graph/sync/ratelimit.ts"
    - "src/lib/graph/sync/token.ts"
    - "src/lib/graph/sync/enrich-prs.ts"
    - "src/lib/graph/sync/__tests__/queue.test.ts"
    - "src/lib/graph/sync/__tests__/ratelimit.test.ts"
    - "src/lib/graph/sync/__tests__/token.test.ts"
    - "src/lib/graph/sync/__tests__/enrich-prs.test.ts"
    - ".planning/phases/16-data-layer-sync-foundation/deferred-items.md"
  modified: []

key-decisions:
  - "rateLimitReset in cachedGitHubFetch is epoch SECONDS (from x-ratelimit-reset header) — handleRateLimit multiplies by 1000 before pauseUntil"
  - "rateLimitResetAt in cachedGitHubGraphQL is already epoch MS (converted from ISO string inside the cache helper) — handleGraphQLRateLimit passes it straight through"
  - "parseRetryAfterMs rejects non-digit strings for the integer path (prevents Date.parse from misreading numeric-looking values)"
  - "pauseUntil short-circuits when already paused — multiple callers during the same rate-limit window cannot stack setTimeout callbacks"
  - "COMMIT_PR_QUERY exported as a named const so (a) Plan 04 can log cache-key collisions and (b) tests can grep-assert the mandatory rateLimit block"

patterns-established:
  - "Sync-layer tests use vi.hoisted for mock references + // @vitest-environment node header (matches Plan 01 pattern)"
  - "Fake-timer pause/resume tests pin vi.setSystemTime to a stable ISO timestamp so HTTP-date parsing is deterministic"
  - "All GraphQL queries MUST embed rateLimit { cost remaining resetAt nodeCount } top-level block (Pitfall 4)"

requirements-completed: [SYNC-04, SYNC-09, SYNC-10, SYNC-11]

# Metrics
duration: 5min
completed: 2026-04-21
---

# Phase 16 Plan 03: Cross-Cutting Sync Concerns (A3) Summary

**Shared concurrency-4 p-queue singleton, REST+GraphQL rate-limit detection with queue pause/auto-resume, silent 401 token-refresh wrapper, and per-commit PR enrichment via cachedGitHubGraphQL — the orthogonal building blocks Plan 16-04's orchestrator composes into runSync().**

## Performance

- **Duration:** 5 min
- **Started:** 2026-04-21T13:45:36Z
- **Completed:** 2026-04-21T13:50:09Z
- **Tasks:** 2 (both TDD)
- **Files created:** 9 | **Files modified:** 0

## Accomplishments

- **SYNC-11 (concurrency cap):** Single `PQueue({ concurrency: 4 })` module-scoped singleton. `queueFetch` / `queueGraphQL` wrappers funnel both REST (`cachedGitHubFetch`) and GraphQL (`cachedGitHubGraphQL`) calls through the same queue, so a burst of per-commit PR enrichments + parallel branch/tag fetches cannot collectively exceed GitHub's abuse-detection budget.
- **SYNC-10 (rate-limit backoff):** `handleRateLimit` (REST, epoch-seconds reset) and `handleGraphQLRateLimit` (GraphQL, epoch-ms reset) pause the shared queue via `pauseUntil(resetAtMs)` when remaining hits 0, and `setTimeout(queue.start, delta)` auto-resumes at reset without the orchestrator needing to track timers. In-flight tasks keep running (intentional — drains cleanly). `parseRetryAfterMs` handles both integer delta-seconds and HTTP-date `Retry-After` values. `isRateLimited` type-guards `GitHubRateLimitedError`.
- **SYNC-09 (401 refresh):** `withGitHubToken(userId, fn)` reads `access_token` from `prisma.account.findFirst({ where: { userId, provider: "github" } })`, calls `fn(token)`, and on `GitHubUnauthorizedError` performs exactly one silent refresh via `https://github.com/login/oauth/access_token` with `grant_type=refresh_token`. Writes new `access_token` / `refresh_token` / `expires_at` back to Account and retries. Missing refresh_token bubbles the 401 unchanged; non-401 errors pass through without touching Account; missing Account throws `"No GitHub account linked"` before invoking `fn`.
- **SYNC-04 (PR enrichment):** `enrichCommitPRs({ repoId, owner, name, commitShas, token, userId })` issues `COMMIT_PR_QUERY` per SHA via `cachedGitHubGraphQL`, upserts `PullRequest` (by `[repoId, number]`) + `PullRequestCommit` (by `[prId, commitSha]`). GraphQL state values `OPEN|CLOSED|MERGED` are lowercased to match schema convention. The `rateLimit { cost remaining resetAt nodeCount }` block is embedded in the query text and Rate-limit cost is accumulated across all SHAs for downstream reporting.
- **Tests:** 27 passing (4 queue + 9 ratelimit + 7 token + 7 enrich-prs). All new tests use `// @vitest-environment node` header and `vi.hoisted` for shared mock references.

## Task Commits

Each task was committed atomically (strict-TDD-within-task pattern per Plan 01 precedent):

1. **Task 1: queue.ts + ratelimit.ts + fake-timer tests** — `1ed913d` (feat)
2. **Task 2: token.ts + enrich-prs.ts + fixture + tests** — `043d78c` (feat)

## Files Created/Modified

### Created

- `src/lib/graph/sync/queue.ts` — Shared PQueue singleton; `queue`, `queueFetch`, `queueGraphQL`, `pauseUntil`, `__resetQueueForTests`
- `src/lib/graph/sync/ratelimit.ts` — `handleRateLimit`, `handleGraphQLRateLimit`, `parseRetryAfterMs`, `isRateLimited`
- `src/lib/graph/sync/token.ts` — `withGitHubToken`, `refreshGitHubToken`, `RefreshedToken` interface
- `src/lib/graph/sync/enrich-prs.ts` — `enrichCommitPRs`, `COMMIT_PR_QUERY`, `EnrichCommitPRsArgs`, `EnrichCommitPRsResult`
- `src/lib/graph/sync/__tests__/queue.test.ts` — 4 tests (concurrency cap, drain, fetch delegation, graphql delegation)
- `src/lib/graph/sync/__tests__/ratelimit.test.ts` — 9 tests (2 REST + 2 GraphQL + 3 retry-after + 2 type-guard)
- `src/lib/graph/sync/__tests__/token.test.ts` — 7 tests (5 wrapper paths + 2 refresh POST body)
- `src/lib/graph/sync/__tests__/enrich-prs.test.ts` — 7 tests (3 query shape + 4 enrichment flow)
- `.planning/phases/16-data-layer-sync-foundation/deferred-items.md` — Logs out-of-scope TS errors

### Modified

None — Plan 01 exports were used read-only; no shared files touched.

### Fixture Note

`src/__tests__/fixtures/github/associated-prs.json` already exists (committed in Plan 02 as part of its REST/fetch fixture generator). My Task 2 Write produced an identical structure, so no actual on-disk diff was introduced. The fixture is shared between Plan 02 (not used) and Plan 03 (the `enrichCommitPRs` tests consume both `with-pr` and `no-pr` keys).

## API Surface for Plan 16-04

From `@/lib/graph/sync/queue`:

```typescript
export const queue: PQueue; // concurrency: 4
export async function queueFetch(url, token, userId): Promise<CachedFetchResult>;
export async function queueGraphQL<T>(query, variables, token, userId): Promise<CachedGraphQLResult<T>>;
export function pauseUntil(resetAtMs: number): void;
```

From `@/lib/graph/sync/ratelimit`:

```typescript
export function handleRateLimit(args: { rateLimitRemaining: number; rateLimitReset: number /* epoch SEC */ }): boolean;
export function handleGraphQLRateLimit(args: { rateLimitRemaining: number; rateLimitResetAt: number /* epoch MS */ }): boolean;
export function parseRetryAfterMs(header: string | null): number;
export function isRateLimited(err: unknown): err is GitHubRateLimitedError;
```

From `@/lib/graph/sync/token`:

```typescript
export async function withGitHubToken<T>(userId: string, fn: (token: string) => Promise<T>): Promise<T>;
export async function refreshGitHubToken(refreshToken: string): Promise<RefreshedToken>;
```

From `@/lib/graph/sync/enrich-prs`:

```typescript
export const COMMIT_PR_QUERY: string; // embeds rateLimit { cost remaining resetAt nodeCount }
export async function enrichCommitPRs(args: {
  repoId: string;
  owner: string;
  name: string;
  commitShas: string[];
  token: string;
  userId: string;
}): Promise<{ totalRateLimitCost: number; prsPersisted: number }>;
```

## Plan 04 Orchestrator Usage Sketch

```typescript
// Entry point wrapped in withGitHubToken so any 401 inside any step triggers
// one silent refresh then retries the whole pipeline with the fresh token.
await withGitHubToken(userId, async (token) => {
  const commits = await queueFetch(commitsUrl, token, userId);
  handleRateLimit({
    rateLimitRemaining: commits.rateLimitRemaining,
    rateLimitReset: commits.rateLimitReset, // epoch SEC from header
  });

  // ... persist commits, then enrich with PRs ...
  const { totalRateLimitCost } = await enrichCommitPRs({
    repoId, owner, name, commitShas, token, userId,
  });

  // After each GraphQL batch, also call handleGraphQLRateLimit.
});
```

## Reset-Unit Confirmation

Confirmed via reading `src/lib/github-cache.ts`:

- `cachedGitHubFetch` exposes `rateLimitReset` as **epoch SECONDS** (parsed from `x-ratelimit-reset` header without unit conversion).
- `cachedGitHubGraphQL` exposes `rateLimitResetAt` as **epoch MS** (converted from `rateLimit.resetAt` ISO string inside the cache helper via `new Date(...).getTime()`).

Plan 04 must call the correct helper for each source — mixing them will cause pause durations that are 1000× too short or too long.

## Cache-Key Collision Note

Because `cacheKey()` hashes the normalized query text, any whitespace-significant edit to `COMMIT_PR_QUERY` will rotate every previously-cached per-commit PR entry. This is desirable (stale data purged) but the orchestrator should log when cache hits drop to 0 after a query edit so operators don't mistake the rotation for an outage. Current key for the production query (computed via `cacheKey(COMMIT_PR_QUERY, { owner:"o", name:"n", oid:"aaaa000000000000000000000000000000000001" })`) will be stable as long as the query text does not change.

## Deviations from Plan

None — plan executed exactly as written. All behavior, file paths, acceptance criteria, and test counts match the plan's specification. The only adjustment was to `parseRetryAfterMs`: tightened the integer branch with `/^\d+$/` to prevent `Date.parse` from accepting numeric-looking strings as years (documented in the source comment).

## Issues Encountered

- Out-of-scope TS errors in `src/lib/graph/sync/persist.ts` (lines 65, 69: `Type 'true' is not assignable to type 'never'`). File is owned by concurrent Plan 16-02; the `upsert.create.unreachable = true/false` assignments likely need `as const` or explicit type. Logged to `deferred-items.md`. Plan 16-02 owns the fix.
- Pre-existing TS error in `src/lib/security/__tests__/orchestrator.test.ts` (filter-predicate type mismatch). Called out in Plan 16-01 SUMMARY as out of scope; still present.

## User Setup Required

None — all code paths are internal. The refresh-token OAuth path only activates when a user's GitHub App emits a `refresh_token` (most do not by default); the code is correct-but-dormant for the majority of installations.

## Next Phase Readiness

Plan 16-04 (orchestrator) is fully unblocked:

- All four cross-cutting modules export stable APIs.
- Compound-key names (`repoId_number`, `prId_commitSha`) verified against `prisma/schema.prisma` Plan 01 migration.
- Reset-unit ambiguity resolved: REST = epoch SEC, GraphQL = epoch MS, with separate helpers.
- `withGitHubToken` is the recommended entry-point wrapper for `runSync()`; any 401 anywhere inside the orchestrator (REST or GraphQL) bubbles as `GitHubUnauthorizedError` and triggers exactly one retry.

Plan 02 (REST bulk sync) and Plan 03 (this) share zero source files — the wave-2 parallelization guarantee held. The only shared artifact is `src/__tests__/fixtures/github/associated-prs.json`, which both plans produced identically.

## Self-Check: PASSED

Verified:
- All 9 created files exist on disk (`test -f` each path)
- Both task commits present in `git log`: `1ed913d`, `043d78c`
- 27 plan tests pass (`npx vitest run src/lib/graph/sync/__tests__/`)
- `grep "concurrency: 4" src/lib/graph/` returns exactly 1 match (queue.ts only)
- `grep "rateLimit { cost remaining resetAt nodeCount }" src/lib/graph/sync/enrich-prs.ts` returns 1 match
- `grep "associatedPullRequests(first: 1" src/lib/graph/sync/enrich-prs.ts` returns 1 match

---
*Phase: 16-data-layer-sync-foundation*
*Plan: 03 — Cross-Cutting Sync Concerns (A3)*
*Completed: 2026-04-21*
