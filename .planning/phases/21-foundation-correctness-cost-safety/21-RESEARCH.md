# Phase 21: Foundation Correctness + Cost Safety - Research

**Researched:** 2026-07-07
**Domain:** Correctness/reliability hardening of the v1.2 sync + classifier foundation (TypeScript/Next.js + Prisma/libSQL + FastAPI Python agent). No new feature stack.
**Confidence:** HIGH — every diagnosis re-verified against the current post-Phase-20 tree by reading each file; line numbers below reflect the CURRENT code, not the 2026-07-03 review.

> This is a verification-of-diagnosis research pass, not an ecosystem survey. The "Standard Stack" is "the code you already have." The value is in (a) confirming each bug is still live at an exact current file:line, (b) the precise change, (c) the test seam, and (d) cross-fix ordering/coupling the planner must respect.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- **FOUND-05 rate-limit UX:** Replace silent `return []` in `src/lib/github.ts` search/trending with a **typed rate-limited result**. UI shows an inline message ("GitHub rate limit hit — try again shortly") **with a live retry-at countdown**. Requires the typed result to carry `resetAt` through to the API response + a small client-side timer.
- **FOUND-03/04 sync pause visibility:** Surface a queue pause via the **existing `lastError` field** on `GET /api/sync/repo/[owner]/[name]/status` as an **informational** message ("Rate limited, resuming at HH:MM"). `status` stays `"running"` (not `"failed"`). Clear `lastError` once the queue resumes. **No schema change.**
- **COST-01 single-flight:** Mirror the **existing sync single-flight lock** (`src/lib/graph/sync/lock.ts`, SYNC-12), NOT an in-memory Set/Map. Survives restarts/multiple instances.
- **COST-02 watchdog:** **Raise the watchdog cutoff** to ≥ worst-case queue-pause duration (~GitHub rate-limit window, ~1 hr). Keep delete-and-retry semantics in `watchdog.ts`. Do NOT switch to upsert-on-completion.
- **Verification:** Prove with **Vitest fixtures simulating actual failure modes** (restart-mid-sync, REST 401, 429-mid-batch, concurrent sync+classify). Existing suite (254/254) stays green.

### Claude's Discretion
- Exact schema/migration mechanics for the `(repoId, sha)` composite PK change (index design, migration approach — project has hit libSQL/Prisma migration friction; see STATE 17-01).
- Exact wording/styling of the rate-limit inline message + countdown component.
- Whether FOUND-06 missing-index additions are a separate migration or bundled with the composite-PK migration.
- Internal implementation of `queueFetch`'s reactive 429 catch (FOUND-04) beyond "pause + re-enqueue."

### Deferred Ideas (OUT OF SCOPE)
- CSRF/IDOR reads (collections ownership scoping, repo ownership scoping on star/fork/collections GETs) — future security pass.
- `Comparison.repoIds` plain-JSON-string integrity (no FK/cascade) — deferred.
- Full rate-limit UI treatment for the commit graph itself (retry-at banners, degraded theming) — that is GRAPH-12, Phase 24.
- All "Other notable findings" / "Python agent" review items NOT listed under FOUND/COST (e.g. `communicate()` timeouts already partly present, `gemini_chat` argv injection, N+1 import queries, `Repo.githubId` per-user uniqueness).
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support (current file:line + fix seam) |
|----|-------------|--------------------------------------------------|
| FOUND-01 | SQLite cache tier no longer drops pagination | `github-cache.ts:186-204` `checkSqliteCache` hardcodes `rateLimitRemaining:-1, rateLimitReset:0, hasMore:false, link:null`; `writeSqliteCache:206-226` never persists those 4 fields; `GithubCache` model (`schema.prisma:256-266`) lacks the columns. Fix = add columns + persist/rehydrate. |
| FOUND-02 | REST 401 triggers token refresh | `github-cache.ts:152-157` throws generic `GitHubCacheError` on any non-ok (incl. 401); `withGitHubToken` (`token.ts:73-74`) only refreshes on `GitHubUnauthorizedError`. Fix = throw `GitHubUnauthorizedError` on REST 401 in `github-cache.ts`. |
| FOUND-03 | GraphQL PR enrichment through shared p-queue | `enrich-prs.ts:78` calls `cachedGitHubGraphQL` directly; `handleGraphQLRateLimit` never called. Fix = route via `queueGraphQL` + call `handleGraphQLRateLimit` per result. |
| FOUND-04 | Reactive 429/secondary-limit handling | `queueFetch` (`queue.ts:21-29`) has no 429 catch; `github-cache.ts:143-149` only handles proactive 403+remaining===0. `GitHubRateLimitedError` (`types.ts:91-98`) already defined but never thrown. Fix = catch 429 in `queueFetch`, `pauseUntil(reset)`, re-enqueue. |
| FOUND-05 | Rate-limit silent fallback replaced | `github.ts:391,426,431,453,461` return `[]`. `resetAt` IS available: `GitHubApiError.rateLimitReset` (epoch **seconds**) is populated at `github.ts:138,147`. Fix = typed union result carrying `resetAt`; thread to trending/search routes + UI. |
| FOUND-06 | Missing indexes added | Confirmed absent: `ChatMessage` (no index at all, `schema.prisma:168-176`); `Repo` (`:68-107` no `@@index([userId])`); `ChatSession` (`:158-166` none); `Comparison` (`:179-186` none); `SecurityReport` (`:287-316` no indexes). Fix = add `@@index` lines + migration. |
| COST-01 | Classifier single-flight guard | `runClassifier` (`classifier.ts:65`) has no lock — sync auto-trigger (`sync/index.ts:245-253`) + manual `POST /api/classify/repo/...` race. Fix = transactional single-flight mirroring `acquireSyncLock`. **See Open Question #1 — lock design decision.** |
| COST-02 | Watchdog cannot delete paused-but-live rows | `watchdog.ts:11` `FIVE_MIN_MS`, delete at `:15-17`. Worst-case queue pause ≈ 1 hr (see §Watchdog Threshold). Fix = raise cutoff to ≥ ~65 min. |
| COST-03 | `classifyingVersion` written in deterministic path | `deterministic.ts` `writeClassification:25-50` never sets `classifyingVersion` (defaults to `1` via schema `:476`). LLM path DOES write it (`classifier.ts:194`). Fix = add `classifyingVersion: CLASSIFYING_VERSION` to both create+update in `deterministic.ts`. |
| COST-04 | Diff `Promise.all` in try + oldest-first merges + fetch timeout | `classifier.ts:156-162` `Promise.all` is OUTSIDE the try (try opens `:164`); merges iterate newest-first in Pass 3 (`:234`, `merges` derived from `committedAt: desc` ordering); `batch.ts:33` fetch has no `AbortSignal`. Three sub-fixes. |
| COST-05 | Python reconciles response SHAs + input caps | `python-agent/main.py:685-722` `classify_commits` validates only response *shape* (`ClassifyResponse.model_validate_json`), never checks returned SHAs == requested SHAs; no batch-size/field-length caps on `ClassifyRequest` (grep for `Field(`/`max_length`/`max_items` = zero hits). Fix = reconcile SHAs + add Pydantic caps. |
| **FOUND-07** *(proposed — see §Scope Addition)* | Composite `(repoId, sha)` PK | `schema.prisma:362` `Commit.sha @id`; propagates to `CommitParent` (`:394-404`), `CommitClassification` (`:469-479`), `CommitLayout` (`:481-488`), `PullRequestCommit` (`:459-467`). **No requirement ID exists — recommend adding FOUND-07.** Highest-risk change in the phase. |
</phase_requirements>

## Summary

All eleven FOUND/COST bugs plus the pulled-in composite-PK collision are **still live** in the current tree. Phase 20 touched `token.ts` (env-name fix, already landed — `token.ts:27-29` reads `GITHUB_ID` with legacy fallback, so FOUND-02's env half is DONE) and `batch.ts`/`main.py` (added `X-Agent-Token` auth), but did not touch any of the correctness sites. Line numbers drifted ≤10 lines from the 2026-07-03 review; corrected values are in the table above and per-requirement sections below.

The phase splits cleanly into three risk tiers:
- **Low-risk, file-local, no schema change:** FOUND-02, FOUND-03, FOUND-04, FOUND-05, COST-02, COST-03, COST-04, COST-05. Each is a small edit at a known site with an existing test file to extend.
- **Medium-risk, schema migration:** FOUND-01 (add 4 columns to `GithubCache`), FOUND-06 (add indexes), COST-01 (single-flight — needs a lock-storage decision, possibly a schema touch).
- **High-risk, structural migration:** the composite-PK change (proposed FOUND-07). It rewrites the PK of the largest table and cascades a new `repoId` column + composite FKs into four child tables, plus every `where: { sha }` / `where: { commitSha }` query in the classifier/reachability/layout/persist paths and every commit-seeding test helper. This is the single change that can break the whole suite; it should be its own plan, sequenced to avoid colliding with the COST fixes that touch the same classifier files.

**Primary recommendation:** Land the eight low-risk fixes first (they de-risk the failure-mode fixtures), then the FOUND-01/06 migrations, then COST-01, and treat the composite-PK migration (FOUND-07) as a dedicated, serialized plan — NOT parallel with COST-01…04, because they edit overlapping files (`classifier.ts`, `deterministic.ts`, `watchdog.ts`).

## Existing Infrastructure to Reuse (the "Standard Stack" for this phase)

| Asset | Location | Reuse for |
|-------|----------|-----------|
| `GitHubRateLimitedError` (already defined, carries `resetAtMs`) | `types.ts:91-98` | FOUND-04 — throw/catch it; **no types.ts change needed** (correction to the additional-context hypothesis). |
| `GitHubUnauthorizedError` (already thrown by GraphQL path, handled by `withGitHubToken`) | `types.ts:84-89`, `token.ts:74` | FOUND-02 — make REST path throw the same type. |
| `pauseUntil(resetAtMs)` (no-op if already paused) | `queue.ts:50-55` | FOUND-04 wiring target. **Known limitation:** `if (queue.isPaused) return` (`:52`) means a *later/longer* reset arriving during an existing pause is ignored — the queue resumes at the first reset even if a subsequent 429 needs longer. Planner should decide whether FOUND-04 must fix this (track max reset) or accept it. |
| `handleGraphQLRateLimit({rateLimitRemaining, rateLimitResetAt})` | `ratelimit.ts:32-39` | FOUND-03 — call after each `queueGraphQL` result. |
| `handleRateLimit` (proactive REST) | `ratelimit.ts:17-25` | Already wired in `sync/index.ts:156`; reference pattern for FOUND-04. |
| `acquireSyncLock({repoId, kind})` transactional preflight | `lock.ts:30-59` | COST-01 template (see caveat below). |
| `queueGraphQL` / `queueFetch` on shared `PQueue({concurrency:4})` | `queue.ts:19,21-42` | FOUND-03/04 both live here. |
| `parseRetryAfterMs(header)` | `ratelimit.ts:46-57` | FOUND-04 — GitHub secondary limits send `Retry-After`, not always `x-ratelimit-reset`; use this to compute pause when reset header absent. |
| `lastError` field (already on `SyncJob` + status response) | `schema.prisma:511`, `status/route.ts:64-69` | FOUND-03/04 informational surface. |
| Test-DB helpers `seedRepo` / `cleanupUser` (+ raw `seedCommit`) | `src/__tests__/helpers/db.ts`, `watchdog.test.ts:15-21` | All integration fixtures. |
| `__resetQueueForTests()` | `queue.ts:58-61` | Reset shared queue between fixture cases. |

**Important correction to CONTEXT/additional-context:** `lock.ts` is **NOT literally `BEGIN IMMEDIATE`.** It is an interactive `prisma.$transaction(async tx => findFirst + create)` application-level preflight (the review calls it an "adapter-mutex", safe single-process only — `lock.ts:34`). The CONTEXT decision "reuse the existing SQLite `BEGIN IMMEDIATE` pattern" should be read as "reuse the existing *transactional single-flight* pattern in `lock.ts`," not as an instruction to write raw `BEGIN IMMEDIATE`. See Open Question #1.

## Per-Requirement Fix Map

### FOUND-01 — SQLite cache pagination truncation (HIGH)
- **Current state:** `checkSqliteCache` (`github-cache.ts:186-204`) rehydrates with `rateLimitRemaining:-1, rateLimitReset:0, hasMore:false, link:null`. `writeSqliteCache` (`:206-226`) persists only `etag/data/fetchedAt/expiresAt`. `GithubCache` model (`schema.prisma:256-266`) has no columns for the four.
- **Why it bites:** After a process restart, a sync within the 5-min freshness window gets page 1 from SQLite with `hasMore:false` → `streamCommits` stops at 100 commits → `runSync` "completes" with a truncated graph and sets `lastSyncedTipSha`; the `isStale` gate (`sync/index.ts:121`) then suppresses re-fetch until the next push. Also poisons `getRateLimitInfo` (`:236-255`, always `-1`).
- **Precise change:** Add `hasMore Boolean`, `link String?`, `rateLimitRemaining Int`, `rateLimitReset Int` to `GithubCache`; write them in `writeSqliteCache`; rehydrate real values in `checkSqliteCache`. (Alternative per review: never serve list endpoints from the SQLite tier — but that loses the restart-resilience the tier exists for; prefer persisting.)
- **Schema/migration:** YES — 4 new columns (all nullable or with defaults to avoid a backfill on existing rows). Can bundle with FOUND-06.
- **Test seam:** New `github-cache.test.ts` fixture — write an entry with `hasMore:true`, evict the in-memory `LRUCache` (or use a fresh module), re-read via `checkSqliteCache`, assert `hasMore===true`. Simulates restart by clearing the module-scoped `cache` (`:43`).
- **Dependency:** none. Its fixture is the "restart-mid-sync" verification case.

### FOUND-02 — REST 401 → token refresh
- **Current state:** `github-cache.ts:152-157` throws `GitHubCacheError(status)` for all non-ok including 401. `withGitHubToken:73-74` only catches `GitHubUnauthorizedError`. Env-name half already fixed in Phase 20 (`token.ts:27-29`).
- **Precise change:** In `github-cache.ts`, before the generic `!response.ok` branch, add `if (response.status === 401) throw new GitHubUnauthorizedError();` (import from `@/lib/graph/types`). GraphQL cache (`github-graphql-cache.ts`) already does this — mirror it.
- **Schema:** none.
- **Test seam:** Extend `token.test.ts`. Mock `fn` to throw `GitHubUnauthorizedError` on first call (via a 401 fetch mock in `github-cache`), assert `refreshGitHubToken` invoked + retry. The "REST 401 mid-sync" fixture.
- **Dependency:** none.

### FOUND-03 — GraphQL enrichment bypasses shared queue
- **Current state:** `enrich-prs.ts:78` calls `cachedGitHubGraphQL` directly (not `queueGraphQL`); result fields used are `result.rateLimitCost` (`:84`) and `result.data.repository` (`:87`).
- **Precise change:** Swap `cachedGitHubGraphQL(...)` → `queueGraphQL(...)` (import from `./queue`) and, after each call, `handleGraphQLRateLimit({ rateLimitRemaining: result.rateLimitRemaining, rateLimitResetAt: result.rateLimitResetAt })`. **Verify** `CachedGraphQLResult` exposes `rateLimitRemaining` + `rateLimitResetAt` (ratelimit.ts already assumes epoch-ms `rateLimitResetAt`; STATE 16-03 confirms GraphQL reset is converted to ms in the cache helper). If those fields aren't on the result type, that is a one-line addition in the graphql cache helper.
- **Schema:** none.
- **Test seam:** `enrich-prs.test.ts` — mock `queueGraphQL` returning `remaining:0`, assert `pauseUntil` called (spy on `queue.ts`). Reuse `__resetQueueForTests`.
- **Dependency:** Pairs with FOUND-04 for the "429-mid-batch" fixture; can land independently.

### FOUND-04 — Reactive 429 handling
- **Current state:** `queueFetch` (`queue.ts:21-29`) awaits `cachedGitHubFetch` with no catch. `github-cache.ts:143-149` converts a *proactive* 403+remaining===0 into a `GitHubCacheError(status:429, rateLimitReset)`. A real HTTP 429 or secondary-limit hits the generic branch (`:152`). Nothing converts either into a pause; `GitHubRateLimitedError` is defined (`types.ts:91`) but never thrown.
- **Precise change (recommended):** In `queueFetch` (and `queueGraphQL`), wrap the call: on catching a `GitHubCacheError` with `status===429`, compute `resetMs = (err.rateLimitReset ?? 0)*1000` (note: REST reset is **epoch seconds** — `github-cache.ts:54,115`), call `pauseUntil(resetMs)`, then re-enqueue the task once. Optionally rethrow `GitHubRateLimitedError(resetMs)` after N retries so callers can surface it. Also handle bare HTTP `429`/`403 + Retry-After` in `github-cache.ts` using `parseRetryAfterMs` (`ratelimit.ts:46`).
- **Informational `lastError` (FOUND-03/04 UX):** the pause is **global** (single shared queue), so it is not tied to one `jobId`. `queueFetch`/`pauseUntil` do not know the running job. Recommended seam: when pausing, `prisma.syncJob.updateMany({ where: { status: "running" }, data: { lastError: \`Rate limited, resuming at ${HH:MM}\` }})`, and on the `queue.start()` timer clear it (`updateMany({ where: { status:"running", lastError: { startsWith:"Rate limited" } }, data:{ lastError:null }})`). `resetAt` **is** available at the pause site (`pauseUntil` receives `resetAtMs`), so "resuming at HH:MM" is computable. **Informational-vs-failure distinction requires no schema field:** the client reads the `(status, lastError)` tuple — `status:"running"` + `lastError` set ⇒ informational; `status:"failed"` + `lastError` ⇒ real failure (`status/route.ts:64-69` already returns both).
- **Schema:** none.
- **Test seam:** `queue.test.ts` — mock `cachedGitHubFetch` to throw a 429 `GitHubCacheError` once then succeed; assert `pauseUntil` spied, task re-runs, result returned. Assert `syncJob.updateMany` called with a "Rate limited" `lastError`. The "429-mid-batch" fixture.
- **Dependency:** **Correction:** additional-context suggested `types.ts` must change before `queue.ts` — it does **not**; `GitHubRateLimitedError` already exists. FOUND-04 is self-contained in `queue.ts` + `github-cache.ts`.

### FOUND-05 — search/trending typed rate-limit result
- **Current state:** `fetchTrendingRepos:391`, `fetchTrendingByTimeWindow:426/431`, `searchGitHubRepos:453/461` return `[]`. On 403, `githubFetch` (`github.ts:124-149`) throws `GitHubApiError` carrying `rateLimitReset` (epoch **seconds**, `:138/:147`). `checkRateLimit` helper (`:61-70`) also extracts it.
- **Precise change:** Introduce a typed result, e.g. `type TrendingResult = { ok: true; repos: NormalizedRepo[] } | { ok: false; rateLimited: true; resetAt: number }`. In the catch blocks, on `GitHubApiError` status 403/429 return `{ ok:false, rateLimited:true, resetAt: err.rateLimitReset }`. Thread through `src/app/api/trending/route.ts` and the search route (JSON body `{ rateLimited, resetAt }`), then the UI renders an inline message + countdown (Claude's discretion on wording/styling; multiply `resetAt` by 1000 for `Date`).
- **Callers to update (trace before editing):** `src/app/api/trending/route.ts`, the search API route, and their client consumers. `fetchTrendingRepos` (`:377`, no try/catch currently) also needs the same treatment or an explicit decision to leave it.
- **Schema:** none.
- **Test seam:** Unit-test each function with a mocked `githubFetch` throwing a 403 `GitHubApiError` — assert `{ ok:false, resetAt }`. Route test asserts JSON shape. Component test for the countdown is optional (UI discretion).
- **Dependency:** none. Note this is the **REST search path (`github.ts`/`githubFetch`)**, entirely separate from the sync cache path (`github-cache.ts`) — do not conflate.

### FOUND-06 — Missing indexes
- **Confirmed absent** (current schema): `ChatMessage` has zero indexes (`:168-176`) → add `@@index([sessionId, createdAt])`; `Repo` (`:68-107`) → add `@@index([userId])`; `ChatSession` (`:158-166`) → add `@@index([userId])`; `Comparison` (`:179-186`) → add `@@index([userId])`; `SecurityReport` (`:287-316`) → add `@@index([userId, createdAt])`. (`FollowedUser` `:252` and `GithubCache` `:265` already have `userId` indexes — leave them.)
- **Schema/migration:** YES — index-only migration (no data change). Claude's discretion whether bundled with FOUND-01 / composite-PK migrations.
- **Test seam:** Indexes are non-behavioral; a `schema.test.ts`-style assertion or a migration-applies-clean check is sufficient. No failure-mode fixture.
- **Dependency:** none.

### COST-01 — Classifier single-flight
- **Current state:** `runClassifier` (`classifier.ts:65`) starts with no guard. Two entry points race: auto-trigger `sync/index.ts:245-253` (dynamic import after happy-path completion) and manual `POST /api/classify/repo/[owner]/[name]`. Concurrent runs re-query the same `pending` set (`:84-95`) → double Anthropic spend + inflated cap + double `AIUsage` rows.
- **Design decision (Open Question #1):** There is **no ClassifierJob/lock table**. Options:
  1. **Reuse `SyncJob` with a new `kind:"classify"`** — but `acquireSyncLock` (`lock.ts:35-42`) blocks on ANY `queued|running` job for the repo regardless of kind, so a classify would block while a sync runs (and vice-versa). That coupling may be *desirable* (don't classify mid-sync) but changes behavior — the auto-trigger fires *after* `releaseSyncLock` so the sync row is already `completed`, so in practice they won't overlap; a manual classify during a sync would be blocked. Needs `SyncJobKind` widened (`types.ts:50`).
  2. **Dedicated lightweight lock table** `ClassifierLock(repoId String @id, startedAt DateTime)` acquired in a `$transaction` (findUnique → throw if present → create), released by delete. Cleanest single-flight, isolates from sync, but adds a table (schema migration). Add a staleness sweep (delete locks older than the watchdog window) so a crashed run self-heals.
  3. **Raw `BEGIN IMMEDIATE`** on a one-row lock — matches the CONTEXT wording most literally but is the least idiomatic in this Prisma/libSQL codebase and interacts with the WAL-lock friction noted in STATE 17-01.
- **Recommendation:** Option 2 (dedicated `ClassifierLock`) with a self-heal sweep — cleanest semantics, mirrors the *transactional preflight* the CONTEXT actually intends, and keeps classify independent of sync. Bundle its migration with FOUND-06.
- **Test seam:** `orchestrator.test.ts` (classifier) — fire two `runClassifier` calls concurrently on the same repo; assert the second throws/no-ops and `invokePythonAgent` is called once. The "concurrent sync+classify" fixture.
- **Dependency:** if Option 2/1, migration must precede the code. Overlaps `classifier.ts` with COST-04 — serialize or same plan.

### COST-02 — Watchdog threshold
- **Current state:** `watchdog.ts:11` `FIVE_MIN_MS = 5*60*1000`; `deleteMany` at `:15-17` on `status:"classifying"` older than cutoff. Called at `classifier.ts:71` (Pass 0). A batch enqueued on the shared queue can be paused by `pauseUntil` for the full reset window while its `CommitClassification` rows sit `classifying` — the watchdog then deletes the in-flight rows (P2025 on the later update, paid result discarded, error-path `AIUsage` double-counts).
- **Worst-case pause (§Watchdog Threshold):** GitHub primary REST/GraphQL limits reset on a rolling **1-hour** window → `pauseUntil(reset)` can delay up to ~3600 s. Secondary/abuse limits use `Retry-After` (seconds to a few minutes). Defensible new cutoff: **≥ 65 min** (e.g. `65 * 60 * 1000`) to cover a full primary-window pause plus batch runtime. Keep delete-and-retry semantics.
- **Precise change:** rename/raise the constant. Keep the `classifiedAt` backdating trick in `classifier.ts:183` consistent (it backdates by 6 min to force watchdog pickup — that value must stay **below** the new cutoff, so a missing-SHA row is NOT immediately eligible; re-evaluate: with a 65-min cutoff, a 6-min backdate no longer triggers reprocessing until 65 min — planner must decide whether missing-SHA rows need a separate shorter retry path). **Flag: COST-02 and the `:183` backdate interact.**
- **Schema:** none.
- **Test seam:** `watchdog.test.ts` already exercises the cutoff (`:40-98`); update the boundary values (10-min-ago row should now be *retained*, only >65-min deleted). Add a case asserting a paused-batch row (say 30 min old) survives.
- **Dependency:** none, but coordinate with the `:183` backdate semantics.

### COST-03 — `classifyingVersion` in deterministic path
- **Current state:** `deterministic.ts` `writeClassification:25-50` sets `types/domains/modelUsed/status/classifiedAt` but never `classifyingVersion` → rows keep the schema default `1` (`:476`). LLM path writes it (`classifier.ts:194`). When `CLASSIFYING_VERSION` is bumped >1, the pending query (`classifier.ts:88-90`) re-selects all reverts/merges every run forever (never converges).
- **Precise change:** add `classifyingVersion: CLASSIFYING_VERSION` (import the const from `../classifier`) to both `create` and `update` in `writeClassification`. Watch for a circular import (`classifier.ts` imports `deterministic.ts`); if it cycles, move `CLASSIFYING_VERSION` to a small shared constants module.
- **Schema:** none.
- **Test seam:** `deterministic.test.ts` — classify a revert, assert `classifyingVersion === CLASSIFYING_VERSION`; bump the const in a test double and assert the row is no longer "pending".
- **Dependency:** none. Touches `deterministic.ts` (shared with COST-04 merge-ordering — same file family).

### COST-04 — Diff resilience + merge ordering + fetch timeout
Three independent sub-fixes:
- **(a) Diff `Promise.all` inside try + per-commit fallback:** `classifier.ts:156-162` runs `Promise.all(batch.map(fetchDiffSummary))` **before** the `try` (`:164`). One 404/403 diff (`fetchDiffSummary`) rejects the whole `Promise.all` → the batch's rows stay `classifying` (already marked at `:139-153`) and the run aborts. Fix = move the diff fetch inside `try`, and make each `fetchDiffSummary` failure fall back (e.g. empty `diffSummary`) via `Promise.allSettled` or a per-item `.catch`.
- **(b) Merge ordering (oldest-first):** merges run in Pass 3 (`classifier.ts:234-237`) iterating the `merges` array, which inherits `pending`'s `orderBy: { committedAt: "desc" }` (`:94`) → newest-first. `labelDeterministic` reads the first-parent's classification (`deterministic.ts:64-79`); a merge-of-merge whose first parent is an older merge is labeled *before* that parent → inherits `chore` fallback instead of the trunk type. Fix = process merges **oldest-first** (`merges.reverse()` or sort ascending by `committedAt`).
- **(c) Fetch timeout:** `batch.ts:33` `fetch` has no `AbortSignal`. A hung Python agent holds a shared-queue slot (`classifier.ts:166`) indefinitely, cascading into the watchdog race. Fix = `AbortSignal.timeout(ms)` (Node 18+/undici supports it) on the fetch, catch the abort as a batch failure.
- **Schema:** none.
- **Test seam:** `orchestrator.test.ts` (classifier) — mock one `fetchDiffSummary` to reject, assert the batch still submits the rest; construct a merge-of-merge fixture and assert inherited type; mock a never-resolving fetch, assert `AbortSignal` fires within timeout. `batch.test.ts` for the timeout unit.
- **Dependency:** all in `classifier.ts`/`batch.ts` — same plan as COST-01/COST-03 to avoid conflicts.

### COST-05 — Python SHA reconciliation + input caps
- **Current state:** `main.py:685-722` `classify_commits` — `ClassifyResponse.model_validate_json(_extract_json(raw))` (`:705`) validates only the response *shape*. It never checks that returned `results[].sha` == requested `request.commits[].sha` (could drop, duplicate, or fabricate SHAs). No caps: grep found zero `Field(...)`/`max_length`/`max_items` on `ClassifyRequest`/`CommitInput`/`DiffSummary` → a caller could submit an unbounded batch or huge fields.
- **Precise change:** after validation, build `requested = {c.sha for c in request.commits}` and `returned = {r.sha for r in result.results}`; reject (HTTP 422) if `returned != requested` (or if any returned SHA ∉ requested). Add Pydantic constraints: `commits: conlist(CommitInput, max_length=20)` (matches the TS `chunkCommits(_,20)` contract, `batch.ts:17`), `message`/`explanation` `max_length`, cap `diffSummary.files` count. Keep the existing retry-once-on-parse (`:696,718`).
- **Note:** the TS side already tolerates missing SHAs (`classifier.ts:171-186` `byIndex` map backdates missing rows), so this is defense-in-depth on the agent boundary, not the only guard — but COST-05 explicitly wants the *server* to reject partial/fabricated batches. Enum validation already exists (STATE 17-01: `CommitType`/`Domain` Pydantic `Literal`s, 422 before LLM).
- **Schema:** none.
- **Test seam:** Python side — `python-agent/` likely has pytest (verify `python-agent/test_*.py`); add a test posting a request whose mocked `_call_claude` returns mismatched SHAs → assert 422. Also assert an over-cap batch is rejected. TS side unaffected.
- **Dependency:** none. Cross-language — isolated to `python-agent/`.

## Scope Addition — Composite `(repoId, sha)` PK (proposed FOUND-07)

**⚠ This is the single riskiest change in the phase and has NO requirement ID. Recommend the planner add `FOUND-07` to `v1.3-REQUIREMENTS.md` §Phase 21 so traceability holds.**

- **Current state:** `Commit.sha @id` (`schema.prisma:362`) — a commit belongs to exactly one repo globally. `persistCommits` uses raw `INSERT OR IGNORE` (STATE 16-02) → syncing a fork after its upstream silently drops shared-history commits; reachability/classification/layout (all keyed by `sha` alone) then share/wrong rows across repos.
- **Cascade surface (why it's high-risk):**
  - `Commit`: `@id` on `sha` → `@@id([repoId, sha])`.
  - `CommitParent` (`:394-404`): currently `@@id([childSha, parentSha])`, FKs `childSha`/`parentSha` → `Commit.sha`. Both parent and child are in the same repo, so add **one** `repoId` column and change both FKs to reference `[repoId, childSha]` / `[repoId, parentSha]`. Prisma composite relations with two relations to the same model + a shared scalar are fiddly — verify the generated SQL.
  - `CommitClassification` (`:469-479`): `commitSha @id` → add `repoId`, composite `@@id([repoId, commitSha])`, FK → `[repoId, sha]`.
  - `CommitLayout` (`:481-488`): same pattern.
  - `PullRequestCommit` (`:459-467`): `@@id([prId, commitSha])`, FK `commitSha` → add `repoId`, FK → `[repoId, sha]`.
  - **Code:** every `where: { sha }` / `where: { commitSha }` / `upsert({ where: { commitSha } })` gains `repoId`. Known sites: `classifier.ts:141,180,187` (upsert/update by `commitSha`), `deterministic.ts:32,65` (`isMerge` count by `childSha`, upsert by `commitSha`), `watchdog.ts:15` (deleteMany — already repo-scopable via `commit.repoId`), `reachability.ts` (sha IN-lists), `persist.ts` (raw INSERT), `enrich-prs.ts:124-130` (`PullRequestCommit` upsert by `prId_commitSha`).
  - **Tests:** every commit-seeding helper. `watchdog.test.ts:15-21` raw `INSERT ... "Commit"(sha,repoId,...)` already includes `repoId` (compatible), but `commitClassification.create({ data:{ commitSha }})` (`:49-77`) omits `repoId` → **breaks** once the child table requires it. `seedCommit` helpers across the suite need `repoId` threaded into classification/layout/parent inserts.
- **Migration mechanics (Claude's discretion, but flag the friction):** SQLite cannot `ALTER` a primary key — Prisma emits a **table-rebuild** (create `_new` with the new PK, copy rows, drop old, rename) for each of the five tables, wrapped in `PRAGMA foreign_keys=OFF`. STATE 17-01 documents that `prisma migrate deploy` was **blocked by the dev-server WAL lock** and the team resorted to a raw-libSQL helper script — which was later flagged as creating `_prisma_migrations` drift and deleted (review "Config/hygiene"). **Recommendation:** author the migration SQL by hand, apply with the dev server stopped, and reconcile `_prisma_migrations` via `prisma migrate resolve` — do NOT reintroduce a bespoke apply-script. Backfill `repoId` on child tables from the parent `Commit` row during the copy step.
- **Ordering:** the composite-PK migration must land **before** any new test that inserts commits/classifications, and its code edits **overlap** `classifier.ts`/`deterministic.ts`/`watchdog.ts` with COST-01/03/04 → **serialize** (do FOUND-07 as its own plan, then rebase the COST plans onto it, or vice-versa; do not parallelize in the same worktree).
- **Test seam:** the definitive fixture — sync repo A (upstream), then sync repo B (fork) sharing history; assert both repos retain the full commit set and independent classifications. Integration via `seedRepo` twice.

## Common Pitfalls (phase-specific)

### Pitfall 1: Global queue vs per-job `lastError`
The shared `PQueue` pause is process-global; there is no `jobId` at the pause site. Writing informational `lastError` must target `syncJob.updateMany({ status:"running" })`, not a specific job. Clearing on resume must be equally broad and must NOT clobber a real failure `lastError` (guard with `lastError: { startsWith: "Rate limited" }`).

### Pitfall 2: Reset units (seconds vs ms)
REST `x-ratelimit-reset` and `GitHubApiError.rateLimitReset` are **epoch seconds** (`github-cache.ts:115`, `github.ts:138`). GraphQL `rateLimitResetAt` is **epoch ms** (STATE 16-03, `ratelimit.ts:35`). `pauseUntil` expects **ms**. FOUND-04/FOUND-05 must `*1000` REST resets. A missed conversion pauses for ~0 ms (thundering retry) or ~50 years.

### Pitfall 3: COST-02 cutoff vs the `:183` backdate
Raising the watchdog cutoff to 65 min interacts with `classifier.ts:183`, which backdates missing-SHA rows by 6 min specifically to make the watchdog re-pick them next run. With a 65-min cutoff that no longer works. Decide: separate short retry path for missing-SHA rows, or accept slower reprocessing.

### Pitfall 4: `queue.isPaused` early-return swallows a longer reset
`pauseUntil` (`queue.ts:52`) ignores a later reset while already paused. Under back-to-back 429s the queue may resume too early. Decide whether FOUND-04 tracks the max reset.

### Pitfall 5: Circular import on `CLASSIFYING_VERSION`
`classifier.ts` imports `deterministic.ts`; COST-03 needs `deterministic.ts` to read `CLASSIFYING_VERSION` from `classifier.ts` → potential cycle. Extract the constant to a leaf module if it cycles.

### Pitfall 6: Migration under WAL lock (STATE 17-01)
Applying any migration (FOUND-01, FOUND-06, COST-01 lock table, FOUND-07) while the dev server holds the libSQL WAL lock fails. Stop the dev server; do not resurrect a bespoke apply-script (it caused `_prisma_migrations` drift last time).

## Anti-Patterns to Avoid
- **In-memory single-flight for COST-01** — explicitly rejected in CONTEXT (doesn't survive restart/multi-instance).
- **Upsert-on-completion for COST-02** — explicitly rejected; raise the threshold instead.
- **New pause primitive for FOUND-04** — reuse `pauseUntil`.
- **New error types for FOUND-02/04** — `GitHubUnauthorizedError`/`GitHubRateLimitedError` already exist.
- **New `lastError`-equivalent schema field** — reuse the existing field + `(status,lastError)` tuple.
- **Bespoke migration apply-script** — caused drift before; use `prisma migrate` with the server stopped.

## State of the Art / Corrections to the 2026-07-03 Review
| Review claim | Current reality |
|--------------|-----------------|
| FOUND-02 env-name mismatch (`GITHUB_CLIENT_ID`) | **Fixed in Phase 20** — `token.ts:27-29` reads `GITHUB_ID` w/ legacy fallback. Only the REST-401-throw half remains. |
| `GitHubRateLimitedError`/`isRateLimited` "dead code" needing activation | Type is **already defined** (`types.ts:91-98`) + `isRateLimited` guard (`ratelimit.ts:59`). FOUND-04 only needs to throw/catch it — **no `types.ts` change** (corrects the additional-context ordering hypothesis). |
| `lock.ts` uses `BEGIN IMMEDIATE` | It uses an **interactive `$transaction` preflight** (adapter-mutex), not raw `BEGIN IMMEDIATE`. |
| Python agent "no `communicate()` timeouts" | Partially addressed — `main.py:437,517` now wrap `communicate()` in `asyncio.wait_for`; the classifier fetch timeout (COST-04c) is on the **TS** side (`batch.ts`), not Python. |
| Line numbers (`:190,:152,:143`, etc.) | Drifted ≤10 lines post-Phase-20; corrected throughout this doc. |

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest 4.1.0 (jsdom + `@vitejs/plugin-react`); Python agent uses pytest (verify `python-agent/test_*.py`) |
| Config file | `vitest.config.ts` (root); `fileParallelism:false` (libSQL connection-level write serialization — do NOT change) |
| Quick run command | `npx vitest run <path>` (single file) |
| Full suite command | `npm test` (`vitest run`) — baseline 254/254 must stay green |
| Integration DB pattern | live `dev.db` via `src/__tests__/helpers/db.ts` (`seedRepo`/`cleanupUser`) + raw `seedCommit` inserts |
| Mock pattern | `vi.hoisted()` + `vi.mock("@/lib/...")` per collaborator (see `sync/__tests__/orchestrator.test.ts:8-70`); sync fetchers accept an injected `fetcher: typeof cachedGitHubFetch` (STATE 16-02); `__resetQueueForTests()` resets the shared queue |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|--------------|
| FOUND-01 | restart → SQLite tier preserves `hasMore` | unit/integration | `npx vitest run src/lib/__tests__/github-cache.test.ts` | ❌ Wave 0 (new) |
| FOUND-02 | REST 401 → refresh + retry | unit | `npx vitest run src/lib/graph/sync/__tests__/token.test.ts` | ✅ extend |
| FOUND-03 | GraphQL enrich pauses via queue | unit | `npx vitest run src/lib/graph/sync/__tests__/enrich-prs.test.ts` | ✅ extend |
| FOUND-04 | 429 → pauseUntil + re-enqueue + informational lastError | unit | `npx vitest run src/lib/graph/sync/__tests__/queue.test.ts` | ✅ extend |
| FOUND-05 | search/trending 403 → typed `{resetAt}` | unit | `npx vitest run src/lib/__tests__/github.test.ts` | ❌ Wave 0 (verify/new) |
| FOUND-06 | indexes present | schema | `npx vitest run src/lib/graph/__tests__/schema.test.ts` | ✅ extend / migration-applies |
| COST-01 | concurrent runClassifier → one submit | integration | `npx vitest run src/lib/graph/classifier/__tests__/orchestrator.test.ts` | ✅ extend |
| COST-02 | paused-batch row survives watchdog | integration | `npx vitest run src/lib/graph/classifier/__tests__/watchdog.test.ts` | ✅ extend (adjust boundaries) |
| COST-03 | deterministic writes classifyingVersion | unit | `npx vitest run src/lib/graph/classifier/__tests__/deterministic.test.ts` | ✅ extend |
| COST-04 | bad diff isolated / merge oldest-first / fetch timeout | unit | `npx vitest run src/lib/graph/classifier/__tests__/{orchestrator,batch}.test.ts` | ✅ extend |
| COST-05 | Python rejects mismatched SHAs + over-cap | unit (pytest) | `cd python-agent && pytest` (verify runner) | ❓ verify |
| FOUND-07 | fork-after-upstream retains both graphs | integration | `npx vitest run src/lib/graph/sync/__tests__/orchestrator.test.ts` (new case) | ✅ extend |

### Sampling Rate
- **Per task commit:** the single `npx vitest run <file>` for the touched requirement (< 30 s).
- **Per wave merge:** `npm test` (full suite, `fileParallelism:false` — ~minutes, deterministic).
- **Phase gate:** full suite 254/254+ green before `/gsd:verify-work`; plus the four CONTEXT-mandated failure-mode fixtures (restart-mid-sync, REST 401, 429-mid-batch, concurrent sync+classify) all present and passing.

### Wave 0 Gaps
- [ ] `src/lib/__tests__/github-cache.test.ts` — restart/rehydration coverage for FOUND-01 (may not exist; verify).
- [ ] `src/lib/__tests__/github.test.ts` — typed rate-limit result for FOUND-05 (verify existence).
- [ ] Confirm `python-agent` pytest runner + a test file for COST-05 (verify `python-agent/requirements*.txt` includes pytest).
- [ ] Migration fixtures: after FOUND-07/FOUND-01/FOUND-06 land, update every commit-seeding helper (`db.ts`, per-test `seedCommit`) to thread `repoId` into classification/layout/parent inserts.
- [ ] Shared queue tests must call `__resetQueueForTests()` in `beforeEach` to avoid cross-test pause bleed.

## Open Questions
1. **COST-01 lock storage (design decision).** No ClassifierJob/lock table exists and `lock.ts` is a transactional preflight, not raw `BEGIN IMMEDIATE`. Options: (1) reuse `SyncJob` with `kind:"classify"` (couples classify to sync single-flight), (2) dedicated `ClassifierLock` table + self-heal sweep (recommended), (3) raw `BEGIN IMMEDIATE` (matches CONTEXT wording literally, least idiomatic). Planner must pick; affects whether a migration is needed.
2. **FOUND-07 requirement ID.** No ID exists for the composite-PK fix. Recommend adding `FOUND-07` to `v1.3-REQUIREMENTS.md` §Phase 21 before planning, else traceability breaks.
3. **COST-02 vs `:183` backdate.** Raising the watchdog cutoff to 65 min defeats the 6-min backdate that forces missing-SHA rows to reprocess. Need a decision (separate short retry path vs accept slower convergence).
4. **FOUND-04 `pauseUntil` max-reset.** Should FOUND-04 also fix `queue.ts:52` ignoring a longer later reset, or is that out of scope (review filed it under "Minor graph")?
5. **CachedGraphQLResult fields.** Verify `queueGraphQL`'s result exposes `rateLimitRemaining` + `rateLimitResetAt` for FOUND-03's `handleGraphQLRateLimit` call; if not, add them in the graphql cache helper (one-liner).

## Sources
### Primary (HIGH — direct source read, current tree)
- `src/lib/github-cache.ts`, `src/lib/github.ts`, `src/lib/graph/sync/{token,queue,enrich-prs,ratelimit,lock,index}.ts`, `src/lib/graph/{classifier.ts,types.ts}`, `src/lib/graph/classifier/{watchdog,deterministic,batch}.ts`, `prisma/schema.prisma`, `python-agent/main.py`, `src/app/api/sync/repo/[owner]/[name]/status/route.ts`, `vitest.config.ts`, `src/__tests__/helpers/db.ts`, `src/lib/graph/{sync,classifier}/__tests__/*`.
- `.agents/code-reviews/2026-07-03-comprehensive-review.md` §"v1.2 FOUNDATION CORRECTNESS" items 6-11 + Minor graph + Python agent.
- `.planning/milestones/v1.3-REQUIREMENTS.md` §Phase 21; `.planning/STATE.md` Accumulated Context (16-02/16-03/17-01/17-02/20-*); `.planning/phases/21-.../21-CONTEXT.md`.

### Notes on method
- CLAUDE.md mandates the RLM Navigator MCP tools; those tools were **not available** in this research session's toolset, so standard `Read`/`Grep`/`Glob` were used. Downstream planning/implementation agents should use `rlm_map`/`rlm_drill`/`rlm_search` per CLAUDE.md when navigating these files.
- GitHub rate-limit window facts (primary limit resets hourly; secondary limits use `Retry-After`) are from GitHub's documented REST behavior corroborated by the in-repo header handling (`x-ratelimit-reset`, `Retry-After` parsing in `ratelimit.ts`). MEDIUM confidence on the exact worst-case; ~1 hr is the defensible upper bound for the watchdog threshold.

## Metadata
**Confidence breakdown:**
- Bug diagnoses / file:line: **HIGH** — every site read in the current tree.
- Fix approach per requirement: **HIGH** for the eight file-local fixes; **MEDIUM** for COST-01 (lock design open) and FOUND-07 (migration mechanics under known WAL-lock friction).
- Test seams: **HIGH** — existing test files + helpers located and read.
- Worst-case pause / watchdog threshold: **MEDIUM** — GitHub window behavior corroborated but not freshly re-verified against GitHub docs.

**Research date:** 2026-07-07
**Valid until:** ~2026-08-07 (stable internal codebase; re-verify line numbers if further phases edit these files).
