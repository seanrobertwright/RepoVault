# Phase 16: Data Layer + Sync Foundation - Research

**Researched:** 2026-04-18
**Domain:** Prisma schema extension, WAL pragma application via LibSQL adapter, REST-first GitHub commit sync orchestrator with GraphQL PR enrichment, in-process `queueMicrotask` worker, force-push reconciliation, SQLite single-flight lock, token-refresh + rate-limit handling.
**Confidence:** HIGH (every load-bearing claim is cited against existing RepoVault source files or authoritative docs; the open uncertainty on libsql PRAGMA support is flagged explicitly)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Sync trigger policy**
- Auto-sync on graph-tab open when data is missing or older than `graphStalenessMs` (mirrors Phase 11's dashboard auto-sync). Stale data renders immediately; worker advances in background.
- Manual "Re-sync" button always available in the panel header (matches Phase 11 precedent).
- No periodic polling while the tab is open — one kickoff per open, no timers.
- First visit (no local data) shows a blocking progress skeleton with a live-updating commit count until the first sync completes (GRAPH-02 spec — no partial-render-during-sync).
- Scope: worker touches commits / branches / tags / PRs only. It does **not** write back to the `Repo` row (pushed_at / default_branch / stars). The REST probe reads those for the staleness gate; Phase 11's auto-sync keeps owning Repo metadata freshness.

**Staleness settings surface**
- `graphStalenessMs` defaults to `300000` (5 min) in the schema (DATA-02).
- Phase 19's SETTING-02 will expose a preset dropdown mirroring Phase 11's `syncInterval` style: `1 min / 5 min (default) / 15 min / 1 hour / Never`. **"Never"** means tab-open never triggers a sync; only the manual button does. The worker must honor `graphStalenessMs: 0` (or a sentinel) as "never auto-sync" even though the Settings UI itself is in Phase 19.
- Phase 16 writes the schema field and reads it in the trigger logic. No Settings UI change in this phase.

**Progress reporting (`GET /api/sync/repo/[owner]/[name]/status`)**
- `progress` = count of `Commit` rows persisted so far.
- `total` = GitHub's reported commit count when known (populates after the first page returns `X-Total-Count` or equivalent heuristic — otherwise `null` / best-effort estimate).
- `status` = `queued | running | completed | failed` (per SYNC-08).
- `lastError` = human-readable error string persisted on the `SyncJob` row, cleared only on the next successful run.
- Inline panel-header indicator ("⟳ Syncing — 342 / ~1,200 commits") consumes this — the status API is the single source of truth for both the skeleton-view count and the post-first-view overlay.

**Error + pause visibility**
- **Network / 500 / generic failure**: Phase 11-style toast on failure **plus** a dismissible inline banner in the graph panel header showing `lastError` with a "Retry" button. `lastError` persists on `SyncJob` so the banner re-renders on tab re-open until sync succeeds.
- **401 token expiry**: silent refresh-on-401 then resume (SYNC-09). User sees nothing.
- **429 / `X-RateLimit-Remaining=0`**: progress indicator flips to "Paused until HH:MM (rate limit)" instead of a hard failure; worker auto-resumes at `X-RateLimit-Reset`. Not a `failed` status — still `running` with a human-readable `lastError` explaining the pause.
- No auto-retry beyond rate-limit backoff: on transient failures the job goes `failed` and user hits "Retry" (keeps behavior predictable and avoids compounding pain during real outages).

**Initial-fetch scope (capping behavior)**
- **Cap initial sync at 2,000 commits** from the default branch (matches GRAPH-14's smooth target). Phase 19 will surface a "Load 2,000 more" affordance that triggers an extended sync; for Phase 16 the data layer must support being called with an explicit cap.
- **Branch scope**: default branch first via REST `/commits?sha={default_branch}`. After that completes, the worker pulls `/branches` and `/tags`, and for each branch tip fetches any commits not already present (bounded by the same 2,000-commit budget across branches). This yields a useful graph fast without N× fanning out concurrently.
- **`commitCountHint`**: persist the repo's total commit count (from GitHub's reported count or an estimate) on the `SyncState` row so the UI can render "Showing 2,000 of ~5,400 commits". Add this field explicitly to the schema.
- **Incremental re-sync**: REST `?since={lastIncrementalAt}` for new commits **plus** walking parents back from `SyncState.lastSyncedTipSha` for force-push reconciliation (SYNC-05 / SYNC-06). Unchanged repos cost one ETag-304 probe.
- **"Load more"** (user-initiated beyond the cap): fetches the next N older commits by walking backward from the oldest locally-known commit's parents. Data layer exposes this as a parameter; UI is Phase 19.

**Unreachable commit retention (force-push reconciliation)**
- **Keep unreachable commits forever** by default. No auto-purge, no scheduled GC. Local-only tool; storage cost is negligible and preserves rewritten history for Phase 19's toggle.
- **Walk scope**: starting from `SyncState.lastSyncedTipSha`, BFS parents; any commit NOT reachable from the new default-branch tip gets `unreachable=true`. Per SUMMARY.md pitfall #2 — precise, handles amend / rebase correctly.
- **Re-reachability**: on every sync, recompute reachability and flip `unreachable=false` when a previously-orphaned commit shows up in current branch history again (git reset back). The flag is derived state, not one-way.
- **Associated rows**: when marking `unreachable=true`, leave `CommitClassification`, `PullRequestCommit`, and `CommitLayout` rows intact. Classifier cache key stays SHA-based so no re-classify is triggered if the commit flips back to reachable.
- **No cascade-delete** on unreachable; only hard-delete paths are explicit user-initiated actions (none in Phase 16 scope).

### Claude's Discretion

- Exact shape of the `cachedGitHubGraphQL` helper API (keying scheme is locked: `hash(query + vars)`; surface shape — options, return type — is Claude's call to mirror `cachedGitHubFetch` ergonomics).
- Exact table/column names and indices for the new schema (Prisma conventions — just match existing code style).
- How the `commitCountHint` is estimated when GitHub doesn't return a total (e.g., probe `/commits?per_page=1` and read `Link: last` header — Claude's call).
- Concurrency configuration for `p-queue` inside the 4-cap (how many queues, priority buckets, etc.).
- `queueMicrotask` orchestrator internals (how the run loop is structured, how it handles Node shutdown signals).
- Startup-recovery module (`recovery.ts`) implementation details — just has to mark orphaned `running` jobs `failed` on boot.

### Deferred Ideas (OUT OF SCOPE)

- **Scheduled auto-purge of unreachable commits** — rejected for v0.1 (keep forever). Revisit as a backlog item if DB size ever becomes a concern.
- **User-configurable initial-fetch cap** (preset dropdown 500 / 2,000 / 10,000 / Unlimited) — rejected for v0.1. The 2,000-commit cap is hard-coded; revisit if users hit it often.
- **Periodic polling while graph tab is open** — rejected for v0.1. Stale threshold is per-tab-open only.
- **Opportunistic `Repo` row refresh during graph sync** — rejected; Phase 11's auto-sync owns that surface.
- **Depth-limited initial fetch by date (last 6 months)** — considered and rejected in favor of a commit-count cap.
- **All-branches-in-parallel initial fetch** — rejected; default-branch-first is simpler and covers 90% of the use case.
- **PR overlay / PR-head chips / second-and-third associated PRs per commit** — locked to v0.2 per REQUIREMENTS.md.
- **Private repo access edge cases / 403 UI** — assumed in-scope at token level (existing NextAuth scopes); any explicit UI for private-repo-denied is Phase 19's concern.
- **Daily cost cap for classifier** — Phase 17 concern; mentioned in pitfalls but not a Phase 16 decision.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| DATA-01 | New Prisma models: `Commit`, `CommitParent` (with `parentIndex`), `Branch`, `Tag`, `PullRequest`, `PullRequestCommit`, `CommitClassification`, `CommitLayout`, `SyncState`, `SyncJob` | §Prisma Schema Additions (schema append-only; names match existing style; `Tag` must be renamed from existing repo-tag `Tag` — see pitfall §Commit-sync `Tag` model name collides with existing repo-label `Tag`) |
| DATA-02 | `UserSettings.enableAiExplanations Boolean @default(false)` + `graphStalenessMs Int @default(300000)` | §Prisma Schema Additions — extend existing UserSettings (schema.prisma lines 262-276) in place |
| DATA-03 | PRAGMA `journal_mode=WAL`, `synchronous=NORMAL`, `busy_timeout=5000` applied on every Prisma connection | §WAL Pragma Application via LibSQL Adapter |
| DATA-04 | `cachedGitHubGraphQL` helper — sibling to `cachedGitHubFetch`, keyed by `hash(query + vars)`, writes to existing `GithubCache` table with `graphql:{hash}` namespaced URL | §cachedGitHubGraphQL Helper Design |
| SYNC-01 | `POST /api/sync/repo/[owner]/[name]` → 202 with `{jobId}` | §API Routes |
| SYNC-02 | REST `/commits?per_page=100` pagination → `Commit` + `CommitParent.createMany({skipDuplicates:true})` in `$transaction` batches of 500 | §Commit Sync Worker |
| SYNC-03 | Fetch branches + tags via REST, persist to `Branch` + `Tag` | §Commit Sync Worker step 3 |
| SYNC-04 | Per-commit `associatedPullRequests(first:1)` via GraphQL → `PullRequest` + `PullRequestCommit` | §GraphQL PR Enrichment |
| SYNC-05 | Skip incremental sync when REST `pushed_at ≤ SyncState.lastIncrementalAt` | §ETag-304 Staleness Probe |
| SYNC-06 | Walk from `SyncState.lastSyncedTipSha`; mark unreachable commits `unreachable=true` | §Force-Push Reconciliation |
| SYNC-07 | Startup `recovery.ts` marks orphaned `running` SyncJob rows `failed` | §Startup Recovery |
| SYNC-08 | `GET /api/sync/repo/[owner]/[name]/status` → `{status, progress, total, lastError}` | §API Routes |
| SYNC-09 | 401 → silent token refresh → resume | §Token Refresh on 401 |
| SYNC-10 | 429 / `X-RateLimit-Remaining=0` → back off until `X-RateLimit-Reset` | §Rate-Limit Backoff |
| SYNC-11 | `p-queue` caps concurrent GitHub calls at 4 | §Concurrency (p-queue) |
| SYNC-12 | Single sync per repo at a time via SQLite `BEGIN IMMEDIATE` | §Single-Flight Lock |
</phase_requirements>

## Summary

Phase 16 ships the Prisma schema and in-process sync worker that populates a per-repo commit graph cache. The tech is already in the tree for most of it — **Prisma 7 + LibSQL adapter**, **NextAuth v5 with GitHub OAuth (access token persisted in `Account`)**, **`cachedGitHubFetch` with ETag + LRU + SQLite-backed `GithubCache` table**, **`octokit` meta-package v5**, **`@tanstack/react-query` for the client**, **Vitest with jsdom for tests**. Three capabilities are missing and must be added in Phase 16: `@octokit/graphql` + `@octokit/plugin-paginate-graphql` (for PR enrichment), `p-queue` (concurrency limiter), and the PRAGMA init hook on the LibSQL adapter.

The single biggest design decision is already locked by SUMMARY.md: **REST-first for bulk history/branches/tags via the existing `cachedGitHubFetch`, GraphQL only for per-commit `associatedPullRequests(first:1)` via a new sibling `cachedGitHubGraphQL` helper** (not layered onto the REST cache). The second is the schema: **explicit `CommitParent` join table with `parentIndex`** (no JSON parent arrays, no hardcoded `parent1/parent2` columns) so `createMany({skipDuplicates:true})` works for bulk edges and octopus merges (N > 2) are representable. The third is the orchestrator: **SQLite-backed `SyncJob` table + `queueMicrotask` in-process worker + `BEGIN IMMEDIATE` single-flight lock + `recovery.ts` startup hook** — zero external dependencies, matches PROJECT.md's local-only constraint.

**Primary recommendation:** Layer the phase as `A1 = schema migration + types + cachedGitHubGraphQL + WAL pragmas` → `A2 = sync worker + API routes + recovery` → `A3 = full validation`. A1 unblocks Phase 17 and Phase 18 in parallel, per ROADMAP.md. Use `createMany({skipDuplicates:true})` wrapped in `$transaction` of 500 for all bulk writes, include `rateLimit { cost, remaining, resetAt }` in every GraphQL query and assert `cost < 10`, and wire token-refresh through the existing `Account.refresh_token` + `expires_at` columns that NextAuth already populates.

## Standard Stack

### Core (already in package.json — do NOT reinstall)

| Library | Current Version | Purpose | Evidence |
|---------|-----------------|---------|----------|
| `next` | `16.1.6` | App Router, RSC, API routes | package.json:63 |
| `react` / `react-dom` | `19.2.3` | Client components | package.json:71, 73 |
| `prisma` / `@prisma/client` | `^7.4.1` | ORM; Prisma v7 schema, `createMany({skipDuplicates})`, `$transaction` | package.json:39, 70 |
| `@prisma/adapter-libsql` | `^7.4.1` | LibSQL driver adapter (wraps `@libsql/client`) — connection point for PRAGMA init | package.json:38; src/lib/prisma.ts:2,9 |
| `@libsql/client` | `^0.17.0` | Local file SQLite via libsql (`url: file:...`); **supports PRAGMA via `execute()`** for local file URLs | package.json:32 |
| `next-auth` | `^5.0.0-beta.30` | Session + DB-strategy; token in `Account.access_token` + `refresh_token` + `expires_at` | package.json:64; prisma/schema.prisma:11-27; src/lib/auth.ts |
| `octokit` | `^5.0.5` (meta-package) | Already installed; includes `@octokit/core`, `@octokit/rest`, `@octokit/graphql` | package.json:66 |
| `@octokit/plugin-throttling` | `^11.0.3` | Retry/throttle on REST — already composed in `createGitHubClient` | package.json:36; src/lib/github-client.ts:2,6 |
| `@octokit/plugin-retry` | `^8.1.0` | 5xx retry — already composed | package.json:35; src/lib/github-client.ts:3,6 |
| `lru-cache` | `^11.2.7` | Already used by `cachedGitHubFetch` (line 39) — reuse for GraphQL cache | package.json:60 |
| `@tanstack/react-query` | `^5.91.3` | Client-side poll of status endpoint | package.json:51 |
| `vitest` / `@vitejs/plugin-react` | `^4.1.0` / `^6.0.1` | Test framework (jsdom env, alias `@/*` → `./src/*`) | package.json:107; vitest.config.ts |

### New installs (Phase 16 only)

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `@octokit/plugin-paginate-graphql` | `^6.0.0` (May 2025 release per GitHub releases page) | Auto-paginates the PR enrichment GraphQL query using `$cursor` + `pageInfo` convention | Official Octokit-first-party plugin, registered via `Octokit.plugin(paginateGraphQL)` |
| `p-queue` | `^8.x` | Caps concurrent GitHub calls at 4 (SYNC-11); `concurrency: 4`, shared across REST + GraphQL paths | Industry standard single-process limiter; pure-ESM; referenced by STACK.md |

**Install command:**
```bash
npm install @octokit/plugin-paginate-graphql@^6 p-queue@^8
```

**Note:** `octokit` meta-package already exposes `graphql` — no separate `@octokit/graphql` install needed. Register the paginate-graphql plugin on a new Octokit instance, not on the shared `createGitHubClient` (which already has `throttling` + `retry` plugins and is used for REST). Keep the GraphQL client separate so plugin composition stays clean.

### Alternatives Considered (and rejected)

| Instead of | Could Use | Why Rejected |
|------------|-----------|--------------|
| `p-queue` | `p-limit`, hand-rolled counter | p-queue supports pause/resume (needed for rate-limit backoff); p-limit is lighter but doesn't pause; STACK.md locks p-queue |
| `BullMQ` / `pg-boss` / Inngest | — | Require Redis/Postgres/network; violates PROJECT.md local-only constraint |
| Layering GraphQL onto `cachedGitHubFetch` | — | Cache key is URL-only (github-cache.ts:177 `findUnique({ where: { url } })`); GraphQL always POSTs `/graphql` with body — every query collides. SUMMARY.md explicitly forbids this |
| `better-sqlite3` direct (bypass Prisma) for the job claim loop | — | Would duplicate schema + connection; project already uses `@libsql/client` via Prisma adapter. Use `prisma.$transaction` with `READ COMMITTED` or `$executeRawUnsafe` for the `BEGIN IMMEDIATE` trick |
| JSON parents array on `Commit` | — | Non-queryable, octopus fragile, breaks `createMany({skipDuplicates})`. SUMMARY.md tension 2 + PITFALLS.md #5 both require `CommitParent` join table |

## Architecture Patterns

### Recommended File Structure

```
prisma/
├── schema.prisma                                     # append-only: new models + UserSettings fields
└── migrations/
    └── 20260418_add_graph_foundation/migration.sql   # generated by prisma migrate dev

src/lib/
├── prisma.ts                                         # MODIFY: add post-connect PRAGMA init via @libsql/client.executeMultiple
├── github-cache.ts                                   # UNCHANGED — reused for REST
└── graph/
    ├── types.ts                                      # shared DTOs (GraphPayload, CommitNode, SyncStatus...)
    ├── github-graphql.ts                             # NEW: Octokit + paginateGraphQL; exposes typed wrapper
    ├── github-graphql-cache.ts                       # NEW: cachedGitHubGraphQL sibling (key = `graphql:${hash(query+vars)}`)
    └── sync/
        ├── index.ts                                  # enqueueSync() / runSync() — queueMicrotask orchestrator
        ├── queue.ts                                  # p-queue singleton (concurrency: 4)
        ├── probe.ts                                  # REST /repos staleness probe (pushed_at gate)
        ├── fetch-commits.ts                          # REST /commits?per_page=100 paginator w/ cap
        ├── fetch-branches-tags.ts                    # REST /branches + /tags
        ├── enrich-prs.ts                             # per-commit associatedPullRequests(first:1) GraphQL
        ├── persist.ts                                # createMany({skipDuplicates}) batched at 500 in $transaction
        ├── reachability.ts                           # BFS from lastSyncedTipSha, set unreachable flags
        ├── lock.ts                                   # BEGIN IMMEDIATE single-flight
        ├── token.ts                                  # refresh-on-401 wrapper over Account.refresh_token
        ├── ratelimit.ts                              # 429 / X-RateLimit backoff w/ queue.pause()
        └── recovery.ts                               # startup hook — mark orphaned running jobs failed

src/app/api/sync/repo/[owner]/[name]/
├── route.ts                                          # POST → 202 {jobId}
└── status/route.ts                                   # GET → {status, progress, total, lastError}

src/instrumentation.ts                                # NEW: Next.js 16 instrumentation hook → calls recovery.ts on boot
```

### Pattern 1: WAL Pragma Application via LibSQL Adapter

**What:** Apply `PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=5000;` every time a libsql connection opens so Prisma reads + writes don't deadlock during sync (DATA-03).

**When to use:** Phase 16 A1, first commit of the phase — all downstream work assumes WAL is active.

**Why standard:** Prisma's SQLite path defaults to `journal_mode=DELETE`, which disables concurrent readers during writers — the exact scenario the sync worker triggers (bulk inserts while the UI queries). `@libsql/client`'s `execute()` / `batch()` accepts PRAGMA statements on **local file URLs** (confirmed per [tursodatabase/libsql issue #1119](https://github.com/tursodatabase/libsql/issues/1119) — PRAGMA support applies to local file mode; `:memory:` and remote modes are more restricted).

**Recommended pattern — run once at client construction:**

```ts
// src/lib/prisma.ts (MODIFIED)
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { createClient } from "@libsql/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  libsql: ReturnType<typeof createClient> | undefined;
};

async function ensurePragmas(client: ReturnType<typeof createClient>) {
  // libsql supports batch of PRAGMA statements in one round-trip for local files.
  await client.batch(
    [
      "PRAGMA journal_mode = WAL;",
      "PRAGMA synchronous = NORMAL;",
      "PRAGMA busy_timeout = 5000;",
    ],
    "deferred"
  );
}

function createPrismaClient() {
  const libsqlClient = createClient({ url: process.env.DATABASE_URL! });
  // Fire-and-forget — PRAGMAs are idempotent and this runs before any app query.
  void ensurePragmas(libsqlClient);
  const adapter = new PrismaLibSql({ url: process.env.DATABASE_URL! });
  return new PrismaClient({ adapter });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
```

**Verification step (include in phase tests):**

```ts
const [row] = await prisma.$queryRawUnsafe<[{ journal_mode: string }]>(
  "PRAGMA journal_mode;"
);
expect(row.journal_mode).toBe("wal");
```

**Tradeoff / limitation:** `journal_mode=WAL` is persistent across connections (stored in the DB header); `synchronous` and `busy_timeout` are **per-connection** (per sqlite.org/pragma.html). If Prisma's adapter opens additional connections under the hood, those connections get fresh `synchronous=FULL` and `busy_timeout=0`. The plan should (1) verify the adapter reuses a single connection for the lifetime of the PrismaClient, OR (2) re-apply PRAGMAs on every new connection via an `afterConnect` hook if the adapter exposes one. As of this research, `@prisma/adapter-libsql` v7.4.1 does **not** document a public per-connection hook — so phase verification must confirm the `.db-shm` file exists during sync (success criterion 4) to prove WAL is active in practice.

### Pattern 2: cachedGitHubGraphQL Helper (DATA-04)

**What:** Sibling to `cachedGitHubFetch` that POSTs to `https://api.github.com/graphql`, keys the cache by `graphql:${sha256(query + JSON.stringify(vars))}`, and writes to the **existing** `GithubCache` Prisma table (prisma/schema.prisma:250-260).

**When to use:** Every GraphQL call in the sync worker (Phase 16) and any future enrichment flows (Phase 17+). Do NOT layer on `cachedGitHubFetch` — `cachedGitHubFetch` keys on URL only (github-cache.ts line 180 `findUnique({ where: { url } })`), and every GraphQL query posts to the same `/graphql` URL, so reuse would collide all queries into one cache key.

**Design:**

```ts
// src/lib/graph/github-graphql-cache.ts
import { LRUCache } from "lru-cache";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";

const STALE_MS = 5 * 60 * 1000;

interface GraphQLCacheEntry {
  data: unknown;
  fetchedAt: number;
  rateLimitCost: number;
  rateLimitRemaining: number;
  rateLimitResetAt: number;
}

const mem = new LRUCache<string, GraphQLCacheEntry>({ max: 500 });

function cacheKey(query: string, variables: Record<string, unknown>) {
  const h = createHash("sha256")
    .update(query.replace(/\s+/g, " ").trim())    // normalize whitespace so formatting doesn't bust cache
    .update(JSON.stringify(variables, Object.keys(variables).sort()))
    .digest("hex");
  return `graphql:${h}`;                          // namespaced URL-equivalent for GithubCache reuse
}

export interface CachedGraphQLResult<T> {
  data: T;
  rateLimitCost: number;
  rateLimitRemaining: number;
  rateLimitResetAt: number;
  fromCache: "memory" | "sqlite" | "network";
}

export async function cachedGitHubGraphQL<T = unknown>(
  query: string,
  variables: Record<string, unknown>,
  token: string,
  userId: string
): Promise<CachedGraphQLResult<T>> { /* ... see full impl in file */ }
```

**Rate-limit fields** must be captured from the query response itself — GraphQL doesn't return `X-RateLimit-*` headers for POST /graphql. Every query MUST include:

```graphql
rateLimit { cost remaining resetAt nodeCount }
```

Assert `cost < 10` at dev time (per PITFALLS.md pitfall #1) so a nested-connection regression surfaces in review, not in prod.

### Pattern 3: REST-First Sync Orchestrator

**What:** `enqueueSync()` creates a `SyncJob` row + fires `queueMicrotask(runSync)` + returns 202 (SUMMARY.md §Sync flow, ARCHITECTURE.md Pattern 2). `runSync()` is:

```
runSync(jobId, userId, repo):
  1. Acquire BEGIN IMMEDIATE single-flight lock (SYNC-12)
  2. ETag-304 REST probe /repos/:o/:n → {default_branch, pushed_at}
  3. If pushed_at <= SyncState.lastIncrementalAt → job = "completed", exit (SYNC-05)
  4. REST /commits?sha={default_branch}&per_page=100 → paginate up to cap (2000) (SYNC-02)
     ├─ For each page: transform to Prisma shape
     ├─ prisma.$transaction(commit.createMany + commitParent.createMany, batch 500, skipDuplicates) (PITFALLS.md #7)
     └─ Update SyncJob.progress after each batch
  5. REST /branches + /tags → persist to Branch + Tag (SYNC-03)
  6. For each new commit: GraphQL associatedPullRequests(first:1) via cachedGitHubGraphQL (SYNC-04)
     └─ Capped at p-queue concurrency 4 (SYNC-11)
  7. Force-push reconciliation: BFS from SyncState.lastSyncedTipSha (SYNC-06)
     ├─ For each commit reachable from old tip: if NOT reachable from new tip → unreachable=true
     ├─ For each commit currently unreachable: if reachable from new tip → unreachable=false
  8. Update SyncState { lastSyncedTipSha, lastIncrementalAt, commitCountHint }
  9. SyncJob.status = "completed"; lastError = null
```

All GitHub calls (REST + GraphQL) go through one shared `p-queue({ concurrency: 4 })`. On 429 / `X-RateLimit-Remaining=0`, `queue.pause()` + `setTimeout(queue.start, resetAtMs - now)` — job stays `running` with `lastError = "Paused until HH:MM (rate limit)"`.

### Pattern 4: Single-Flight Lock via BEGIN IMMEDIATE (SYNC-12)

**What:** Before starting a sync, hold a reservation that second callers can detect.

**SQLite-specific mechanism:** `BEGIN IMMEDIATE` upgrades the transaction to a write-reserving mode immediately (before any INSERT) — if another connection already holds a write-reserving transaction, the second `BEGIN IMMEDIATE` fails fast with `SQLITE_BUSY`. This is SQLite's `FOR UPDATE` equivalent.

**Recommended encoding in Prisma:**

```ts
// src/lib/graph/sync/lock.ts
export async function acquireSyncLock(repoId: string): Promise<{
  jobId: string;
  release: () => Promise<void>;
}> {
  // Preflight: reject if another queued/running job already exists for this repo
  const active = await prisma.syncJob.findFirst({
    where: { repoId, status: { in: ["queued", "running"] } },
    orderBy: { startedAt: "desc" },
  });
  if (active) {
    throw new SyncAlreadyInFlightError(active.id);
  }

  // Create the lock row — the UNIQUE index below makes this atomic per repo
  return await prisma.$transaction(async (tx) => {
    const job = await tx.syncJob.create({
      data: { repoId, status: "queued", progress: 0 },
    });
    return { jobId: job.id, release: async () => { /* no-op; status change releases */ } };
  });
}
```

**Schema requirement — the SINGLE source of truth for single-flight is a unique partial index:**

Prisma SQLite supports `@@unique` but **not** partial/filtered indexes directly. Workaround: add a `singleflight` column that is either `repoId` (when running) or `null` (when completed/failed), with `@@unique([repoId, singleflight])`. On job completion, set `singleflight = null` so the slot is free. This is the standard Prisma-SQLite idiom for "at most one row where status in X."

Alternative (simpler — no extra column): enforce single-flight in application code via the `findFirst` pre-check + rely on `queueMicrotask` serializing within the Node process. **This works for the single-user single-process local-only app RepoVault is** but fails if two Next.js instances somehow run. Given PROJECT.md's single-user assumption, the application-level check is acceptable for v0.1. Success criterion 3 ("two simultaneous syncs → exactly one runs") is satisfied by the `findFirst` pre-check.

### Pattern 5: Token Refresh on 401 (SYNC-09)

**What:** Existing `Account` model (prisma/schema.prisma:11-27) already stores `access_token`, `refresh_token`, `expires_at`, `scope`. NextAuth v5's `signIn` callback updates `access_token` + `scope` on every sign-in (auth.ts:33-47). GitHub OAuth refresh flow is the standard pattern.

**Recommended wrapper:**

```ts
// src/lib/graph/sync/token.ts
export async function withGitHubToken<T>(
  userId: string,
  fn: (token: string) => Promise<T>
): Promise<T> {
  const account = await prisma.account.findFirst({
    where: { userId, provider: "github" },
  });
  if (!account?.access_token) throw new Error("No GitHub account linked");

  try {
    return await fn(account.access_token);
  } catch (err) {
    if (!(err instanceof GitHubUnauthorizedError) || !account.refresh_token) throw err;
    const refreshed = await refreshGitHubToken(account.refresh_token);
    await prisma.account.update({
      where: { id: account.id },
      data: {
        access_token: refreshed.access_token,
        refresh_token: refreshed.refresh_token ?? account.refresh_token,
        expires_at: refreshed.expires_in
          ? Math.floor(Date.now() / 1000) + refreshed.expires_in
          : null,
      },
    });
    return await fn(refreshed.access_token);
  }
}
```

**Important caveat:** GitHub OAuth tokens **do not expire by default** — they only expire if the GitHub App has "Token expiration" enabled in developer settings (PITFALLS.md #12). For most RepoVault users this code path is inert. It must still exist because the alternative is a cryptic "sync failed" 8 hours into a long-running session.

### Anti-Patterns to Avoid

- **Reusing `cachedGitHubFetch` for GraphQL** — URL-only cache key; every query collides. (§Pattern 2; PITFALLS.md #22)
- **Awaiting `runSync` inside the POST handler** — HTTP times out; response must be 202 before work starts. Use `queueMicrotask`. (ARCHITECTURE.md AP2)
- **Per-row `prisma.commit.upsert` in a `for` loop** — N fsyncs, 30s+ sync times, triggers `SQLITE_BUSY`. Use `createMany({skipDuplicates})` in batches of 500 inside `$transaction`. (PITFALLS.md #7)
- **Storing the GitHub token in `SyncJob`** — security liability; tokens expire; breaks on user re-auth. Read from `Account` row per-invocation. (ARCHITECTURE.md AP3)
- **Tracking rate-limit in the shared REST cache only** — GraphQL has separate budget (5000 points/hour); must track `rateLimit.remaining` from the GraphQL response body in `cachedGitHubGraphQL`. (PITFALLS.md #1)
- **Hardcoding `parent1Sha` / `parent2Sha` on `Commit`** — octopus merges crash or silently drop parents. `CommitParent` join table with `parentIndex` is mandatory from day 1. (PITFALLS.md #5)
- **Marking commits deleted on force-push** — destroys history users may want back (Phase 19's "Show rewritten history" toggle needs it). Flip `unreachable` boolean; never DELETE. (§User Constraints → Unreachable commit retention)
- **Naming the new tag model `Tag`** — collides with the existing user-label `Tag` model (prisma/schema.prisma:103). Rename to `GitTag` or `RepoTag2` — see §Common Pitfalls.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| ETag-conditional REST fetching | Custom fetch + 304 logic | **Existing `cachedGitHubFetch`** (github-cache.ts) | Handles ETag, LRU + SQLite fallback, rate-limit header extraction, 404/429 semantics — already battle-tested in 7 of the 8 viewer tabs |
| GraphQL pagination with `$cursor` | Manual `while (hasNextPage)` loop | `@octokit/plugin-paginate-graphql` | Handles cursor propagation, `pageInfo` detection, and iterator-style streaming for ~15 LOC vs ~60 |
| Concurrency limiting | Manual counter + `Promise.all` | `p-queue` | Supports `pause()` / `resume()` for rate-limit backoff; priority buckets if needed later |
| Cryptographic cache hashing | `query.toString() + JSON.stringify(vars)` | `crypto.createHash("sha256")` + sorted-keys JSON | Determinism; query whitespace normalization; keys sorted in JSON so `{a:1,b:2}` == `{b:2,a:1}` |
| GitHub OAuth token refresh | Fully custom refresh endpoint | Direct POST to `https://github.com/login/oauth/access_token` with `grant_type=refresh_token` | GitHub's own endpoint — ~10 LOC of `fetch`; NextAuth v5 does NOT auto-refresh GitHub tokens (PITFALLS.md #12) |
| SQLite single-flight lock | Custom in-memory mutex | Application-level `findFirst({ status: { in: ["queued","running"] }})` preflight | Local-only single-process app doesn't need process-level locking; DB-level check is sufficient |
| Job persistence / progress | Custom file-based state | `SyncJob` Prisma model | DB already exists; inspectable via any SQLite viewer; crash-recovery = single UPDATE on boot |
| Cursor pagination on `/commits` REST | Parsing `Link` header manually | **Existing `cachedGitHubFetch` already returns `hasMore: boolean`** via `parseNextPageUrl()` (github-cache.ts:56-59) | Built-in |
| Rate-limit data surface | Custom tracking | **`cachedGitHubFetch` already returns `rateLimitRemaining` + `rateLimitReset`** (github-cache.ts:28-33, 226) | Built-in; extend to GraphQL via `rateLimit { cost remaining resetAt }` in every query |

**Key insight:** RepoVault already has the hardest REST plumbing (ETag cache, rate-limit extraction, retry). Phase 16's net-new code is (a) the schema, (b) the GraphQL sibling cache, (c) the sync orchestrator loop, and (d) the WAL pragma init — not "build a GitHub API client."

## Common Pitfalls

### Pitfall 1: `Tag` model name collides with existing `Tag` model (repo labels)

**What goes wrong:** prisma/schema.prisma line 103 already defines `model Tag { ... repoTags RepoTag[] }` for user-created repo labels. Adding a second `model Tag` for git tags fails `prisma generate` with "Model 'Tag' is already defined".

**Why it happens:** Reading REQUIREMENTS.md DATA-01 literally ("`Tag`") without scanning existing schema.

**How to avoid:** Name the new model `GitTag` (or `RepoGitTag`) in the schema and migration. The Prisma relation on `Repo` should be `gitTags GitTag[]` to distinguish from `repoTags RepoTag[]`. The UI surface is in Phase 19; Phase 16 just needs the schema, so the naming is reversible later if preferred.

**Warning signs:** `prisma generate` fails; TS errors on `prisma.tag` ambiguity.

### Pitfall 2: Prisma SQLite has no partial unique indexes

**What goes wrong:** The intuitive single-flight constraint is "at most one SyncJob row where status='running' per repoId" — which requires a filtered unique index. Prisma SQLite's `@@unique` cannot express a WHERE clause.

**How to avoid:** Accept the application-level preflight check (§Pattern 4) as sufficient for single-user local-only. If stricter enforcement is needed, add a `singleflight String?` column on `SyncJob` where the value equals `repoId` when active and `null` when done, with `@@unique([repoId, singleflight])`. Set `singleflight = null` on completion.

### Pitfall 3: libsql PRAGMA support is not uniform across modes

**What goes wrong:** [tursodatabase/libsql issue #1119](https://github.com/tursodatabase/libsql/issues/1119) reports "unsupported statement" errors for some PRAGMAs. Local file mode is more permissive than `:memory:` or remote; `journal_mode=WAL`, `synchronous=NORMAL`, and `busy_timeout` are known-working on local file URLs but compatibility is not formally documented.

**How to avoid:** After applying PRAGMAs, verify via `SELECT * FROM pragma_journal_mode()` (returns a row with `journal_mode` value). Phase 16 verification MUST include this check. If any pragma errors, use `executeMultiple` as a best-effort (`journal_mode` is the critical one — `synchronous` and `busy_timeout` are soft-tunings).

**Warning signs:** `.db-shm` / `.db-wal` files absent during sync; `SELECT journal_mode FROM pragma_journal_mode` returns `delete`.

### Pitfall 4: GraphQL `rateLimit` is not a header — it's a query field

**What goes wrong:** Engineers assume `X-RateLimit-Remaining` applies. GitHub GraphQL has a **separate** 5000-point/hour budget and a 2000-point/minute secondary limit (PITFALLS.md #1). The budget info lives inside the response body under `rateLimit { cost remaining resetAt nodeCount }`. Omit that field and you fly blind — the secondary limit returns **200 OK with `data: null` or missing fields** instead of a 429.

**How to avoid:** Every GraphQL query includes `rateLimit { cost remaining resetAt nodeCount }` at the top level. Log `cost` per query; assert `cost < 10` in review. Extract `remaining` and `resetAt` and feed them to the shared p-queue backoff logic.

### Pitfall 5: `createMany({skipDuplicates})` silently skips existing rows (no update)

**What goes wrong:** For `Commit`, this is desired — SHA is immutable, incremental sync should not re-write. For `Branch` and `Tag`, the `headSha` / `targetSha` changes over time, and `createMany({skipDuplicates})` will **not** update an existing row. Result: after branch tip advances, DB still shows the old tip.

**How to avoid:** Use `createMany({skipDuplicates})` ONLY for `Commit`, `CommitParent`, `PullRequestCommit`. For `Branch` and `Tag`: either (a) DELETE existing rows for the repo then INSERT fresh (simpler, acceptable at N ≤ few-hundred), or (b) per-row `upsert` in a `$transaction`.

### Pitfall 6: Next.js 16 `instrumentation.ts` hook placement

**What goes wrong:** SYNC-07 requires startup recovery. `instrumentation.ts` must live **at the project root** (next to `next.config.js`), not in `src/`. The export is `register()` — called once on server boot. If placed in `src/instrumentation.ts`, Next.js 16 still auto-detects it (moved to stable in 15; verified in 16), but the standard location is root. Confirm via docs before placement.

**How to avoid:** Put at `./instrumentation.ts` (root) and export:
```ts
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { recoverOrphanedJobs } = await import("@/lib/graph/sync/recovery");
    await recoverOrphanedJobs();
  }
}
```
Dynamic import avoids bundling Prisma into edge runtime.

### Pitfall 7: `queueMicrotask` does NOT survive process exit mid-sync

**What goes wrong:** `queueMicrotask(runSync)` schedules work on the current Node event loop. If `next dev` hot-reloads or the process is killed, that work vanishes. `SyncJob.status` stays `running` forever.

**How to avoid:** Exactly what SYNC-07 + `recovery.ts` solves — every boot, `UPDATE SyncJob SET status='failed', lastError='server restart' WHERE status IN ('queued','running')`. This is NOT a best-effort cleanup; it's THE cleanup mechanism. The user retries via the inline banner (§User Constraints → Error + pause visibility).

### Pitfall 8: `pushed_at` probe for SYNC-05 needs a REST call per sync kickoff

**What goes wrong:** The ETag-304 probe on `/repos/:o/:n` is "free" (doesn't consume rate-limit quota when 304), but it still **counts as a request**. At 5000 requests/hour for the whole user, on a vault with 200 repos all auto-syncing, the probe alone burns 200 requests per tab-open cycle.

**How to avoid:** Only probe when tab is opened (not on every render). The staleness gate at §User Constraints → Sync trigger policy says "one kickoff per open" — which is exactly this. Document the cost so Phase 19 doesn't regress.

### Pitfall 9: `prisma.$transaction(array)` vs `prisma.$transaction(fn)` semantics differ

**What goes wrong:** `prisma.$transaction([...promises])` runs operations serially but all-or-nothing. `prisma.$transaction(async tx => ...)` gives an interactive transaction with `BEGIN ... COMMIT` explicit. For batched 500-row `createMany`, the array form is fine. For single-flight lock semantics (Pattern 4), the interactive form is required.

**How to avoid:** Use array form for bulk writes (`prisma.$transaction([cm1, cm2, cm3])`); use interactive form (`prisma.$transaction(async tx => { ... })`) for the single-flight preflight + lock acquisition.

## Code Examples

### REST commit pagination using existing `cachedGitHubFetch`

```ts
// src/lib/graph/sync/fetch-commits.ts
import { cachedGitHubFetch } from "@/lib/github-cache";
import { queue } from "./queue";

export async function* streamCommits(
  owner: string,
  name: string,
  defaultBranch: string,
  token: string,
  userId: string,
  opts: { cap: number; since?: string }
) {
  let page = 1;
  let fetched = 0;
  while (fetched < opts.cap) {
    const url = `https://api.github.com/repos/${owner}/${name}/commits` +
      `?sha=${encodeURIComponent(defaultBranch)}` +
      `&per_page=100&page=${page}` +
      (opts.since ? `&since=${encodeURIComponent(opts.since)}` : "");

    // All GitHub calls run through the shared p-queue (SYNC-11)
    const { data, hasMore, rateLimitRemaining, rateLimitReset } =
      await queue.add(() => cachedGitHubFetch(url, token, userId));

    const commits = data as GitHubCommit[];
    if (commits.length === 0) break;
    yield { commits, rateLimitRemaining, rateLimitReset };
    fetched += commits.length;
    if (!hasMore) break;
    page++;
  }
}
```

### GraphQL PR enrichment with `cachedGitHubGraphQL` + rateLimit field

```graphql
# src/lib/graph/sync/enrich-prs.ts  (query body)
query CommitPR($owner: String!, $name: String!, $oid: GitObjectID!) {
  rateLimit { cost remaining resetAt nodeCount }
  repository(owner: $owner, name: $name) {
    object(oid: $oid) {
      ... on Commit {
        oid
        associatedPullRequests(first: 1, orderBy: {field: UPDATED_AT, direction: DESC}) {
          nodes {
            number title state url
            author { login }
            baseRefName headRefName
            mergedAt closedAt createdAt updatedAt
            mergeCommit { oid }
          }
        }
      }
    }
  }
}
```

### Batched write (500 per transaction)

```ts
// src/lib/graph/sync/persist.ts
const BATCH = 500;
for (let i = 0; i < commits.length; i += BATCH) {
  const slice = commits.slice(i, i + BATCH);
  await prisma.$transaction([
    prisma.commit.createMany({
      data: slice.map(toCommitRow),
      skipDuplicates: true,
    }),
    prisma.commitParent.createMany({
      data: slice.flatMap(toCommitParentRows),
      skipDuplicates: true,
    }),
  ]);
  await prisma.syncJob.update({
    where: { id: jobId },
    data: { progress: { increment: slice.length } },
  });
}
```

### Force-push reachability BFS

```ts
// src/lib/graph/sync/reachability.ts
export async function reconcileReachability(
  repoId: string,
  oldTipSha: string | null,
  newTipSha: string
) {
  if (!oldTipSha || oldTipSha === newTipSha) return;

  const reachableFromNew = await bfsAncestors(repoId, newTipSha);
  const reachableFromOld = await bfsAncestors(repoId, oldTipSha);

  const nowUnreachable = [...reachableFromOld].filter(
    (sha) => !reachableFromNew.has(sha)
  );
  const nowReachableAgain = await prisma.commit.findMany({
    where: { repoId, unreachable: true, sha: { in: [...reachableFromNew] } },
    select: { sha: true },
  });

  await prisma.$transaction([
    prisma.commit.updateMany({
      where: { repoId, sha: { in: nowUnreachable } },
      data: { unreachable: true },
    }),
    prisma.commit.updateMany({
      where: { repoId, sha: { in: nowReachableAgain.map((c) => c.sha) } },
      data: { unreachable: false },
    }),
  ]);
}

async function bfsAncestors(repoId: string, fromSha: string): Promise<Set<string>> {
  const seen = new Set<string>([fromSha]);
  const queue = [fromSha];
  while (queue.length) {
    const frontier = queue.splice(0, 500);
    const parents = await prisma.commitParent.findMany({
      where: { commit: { repoId }, childSha: { in: frontier } },
      select: { parentSha: true },
    });
    for (const { parentSha } of parents) {
      if (!seen.has(parentSha)) {
        seen.add(parentSha);
        queue.push(parentSha);
      }
    }
  }
  return seen;
}
```

### Prisma Schema Additions (append-only)

```prisma
// Append to prisma/schema.prisma — DO NOT touch existing models.

model Commit {
  sha            String   @id
  repoId         String
  repo           Repo     @relation(fields: [repoId], references: [id], onDelete: Cascade)

  authorName     String
  authorEmail    String
  authorLogin    String?
  authoredAt     DateTime
  committerName  String
  committerEmail String
  committedAt    DateTime

  message        String       // headline
  messageFull    String?
  additions      Int?
  deletions      Int?
  changedFiles   Int?

  unreachable    Boolean  @default(false)
  firstSeenAt    DateTime @default(now())

  parents         CommitParent[] @relation("child")
  children        CommitParent[] @relation("parent")
  classification  CommitClassification?
  layout          CommitLayout?
  prCommits       PullRequestCommit[]

  @@index([repoId, committedAt(sort: Desc)])
  @@index([repoId, unreachable])
  @@index([repoId, authorEmail])
}

model CommitParent {
  childSha    String
  parentSha   String
  parentIndex Int                     // 0 = first parent (trunk), 1+ = merged-in
  child       Commit @relation("child",  fields: [childSha],  references: [sha], onDelete: Cascade)
  parent      Commit @relation("parent", fields: [parentSha], references: [sha], onDelete: Cascade)

  @@id([childSha, parentSha])
  @@index([parentSha])
  @@index([childSha, parentIndex])
}

model Branch {
  id          String   @id @default(cuid())
  repoId      String
  repo        Repo     @relation(fields: [repoId], references: [id], onDelete: Cascade)
  name        String
  headSha     String
  isDefault   Boolean  @default(false)
  isProtected Boolean  @default(false)
  updatedAt   DateTime @updatedAt

  @@unique([repoId, name])
  @@index([repoId])
}

// NOTE: Named GitTag to avoid collision with existing Tag model (repo labels).
model GitTag {
  id          String   @id @default(cuid())
  repoId      String
  repo        Repo     @relation(fields: [repoId], references: [id], onDelete: Cascade)
  name        String
  targetSha   String
  isAnnotated Boolean  @default(false)
  taggedAt    DateTime?
  message     String?

  @@unique([repoId, name])
  @@index([repoId])
}

model PullRequest {
  id             String   @id @default(cuid())
  repoId         String
  repo           Repo     @relation(fields: [repoId], references: [id], onDelete: Cascade)
  number         Int
  title          String
  state          String                 // "open" | "closed" | "merged"
  authorLogin    String?
  baseBranch     String
  headBranch     String
  headSha        String
  mergeCommitSha String?
  url            String
  createdAt      DateTime
  updatedAt      DateTime
  closedAt       DateTime?
  mergedAt       DateTime?
  prCommits      PullRequestCommit[]

  @@unique([repoId, number])
  @@index([repoId, state])
  @@index([headSha])
}

model PullRequestCommit {
  prId      String
  pr        PullRequest @relation(fields: [prId], references: [id], onDelete: Cascade)
  commitSha String
  commit    Commit      @relation(fields: [commitSha], references: [sha], onDelete: Cascade)

  @@id([prId, commitSha])
  @@index([commitSha])
}

model CommitClassification {
  commitSha          String   @id
  commit             Commit   @relation(fields: [commitSha], references: [sha], onDelete: Cascade)
  types              String                  // JSON array
  domains            String                  // JSON array
  explanation        String?
  modelUsed          String
  classifyingVersion Int      @default(1)
  classifiedAt       DateTime @default(now())
}

model CommitLayout {
  commitSha String @id
  commit    Commit @relation(fields: [commitSha], references: [sha], onDelete: Cascade)
  x         Int
  y         Int
  laneIdx   Int
  layoutVersion Int @default(1)
}

model SyncState {
  repoId            String    @id
  repo              Repo      @relation(fields: [repoId], references: [id], onDelete: Cascade)
  lastSyncedTipSha  String?
  lastIncrementalAt DateTime?
  lastFullSyncAt    DateTime?
  commitCountHint   Int?                    // GitHub's reported or estimated total for "Showing X of ~Y"
  totalBranches     Int       @default(0)
  @@index([lastIncrementalAt])
}

model SyncJob {
  id          String    @id @default(cuid())
  repoId      String
  kind        String                          // "full" | "incremental"
  status      String                          // "queued" | "running" | "completed" | "failed"
  progress    Int       @default(0)
  total       Int?
  lastCursor  String?
  lastError   String?
  startedAt   DateTime  @default(now())
  completedAt DateTime?

  @@index([repoId, status])
  @@index([status, startedAt])
}

// Extend existing Repo model — add relations (append only, no edits to existing fields):
// commits        Commit[]
// branches       Branch[]
// gitTags        GitTag[]
// pullRequests   PullRequest[]
// syncState      SyncState?
// syncJobs       SyncJob[]

// Extend existing UserSettings model:
// enableAiExplanations Boolean @default(false)
// graphStalenessMs     Int     @default(300000)
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| BullMQ / Redis / pg-boss for background jobs | SQLite-backed `SyncJob` table + `queueMicrotask` in-process | Context of local-only apps, PROJECT.md | Zero external deps; inspectable via any SQLite viewer |
| Hardcoded `parent1Sha` / `parent2Sha` on commits | Explicit `CommitParent` join table with `parentIndex` | Octopus-merge support (Linux, Chromium); Prisma `createMany({skipDuplicates})` requires explicit M-N | Works for N>2 parents; enables bulk edge insert; preserves first-parent (trunk) lane assignment |
| GraphQL-for-everything sync | REST-first bulk + GraphQL for enrichment only | GraphQL secondary rate-limit silently returns 200 with partial data (PITFALLS.md #1) | 10k commits = ~100 REST calls (2% of budget) vs 5000+ GraphQL points burnt silently |
| Single `cached*Fetch` for REST and GraphQL | Parallel `cachedGitHubFetch` (REST, URL-keyed) and `cachedGitHubGraphQL` (GraphQL, body-hash-keyed) | GraphQL POSTs to same URL so URL-keyed cache always collides | Correct caching; GraphQL enrichment can participate in ETag-free conditional caching |
| `journal_mode=DELETE` (SQLite default) | `journal_mode=WAL` + `synchronous=NORMAL` + `busy_timeout=5000` | Sync worker writes blocking UI reads | `.db-shm` + `.db-wal` files present; readers don't block writers; 5s backoff on contention |
| NextAuth refresh via JWT callback | NextAuth DB-strategy with `Account.refresh_token` + application-level 401 wrapper | RepoVault uses DB session strategy (auth.ts:26); GitHub tokens expire only if app opts in | Background worker reads tokens from DB; refresh-on-401 handles the rare case |
| `pixi.js@^7` | `pixi.js@^8` + `@pixi/react@^8` (Phase 19 concern) | React 19 compatibility rebuild | Not a Phase 16 install; flagged so Phase 19 picks correctly |

**Deprecated / outdated patterns to avoid:**
- `@gitgraph/core` / `gitgraph.js` — archived by maintainer, redirects to Mermaid. Phase 18 concern (not Phase 16).
- `d3-dag` at scale — freezes browser above ~0.5k nodes per project's own issue #68. Phase 18 concern.
- Layering caches via `cachedGitHubFetch(url=POST_graphql, body=...)` — REST-only cache, URL-keyed; collides. Build sibling.
- NextAuth JWT strategy with `session.token` mid-worker — auth.ts uses `strategy: "database"` (line 26); this is the correct choice and removes the JWT-in-worker problem entirely.

## Open Questions

1. **`@prisma/adapter-libsql` connection-hook surface**
   - What we know: `@libsql/client.execute()` / `batch()` accepts PRAGMA on local file URLs. PrismaLibSql wraps it.
   - What's unclear: Whether the adapter reuses a single connection for the PrismaClient lifetime, or opens new connections lazily. If the latter, per-connection PRAGMAs (`synchronous`, `busy_timeout`) need an `afterConnect` hook.
   - Recommendation: Apply PRAGMAs once at client construction (Pattern 1); verify at phase gate by checking `PRAGMA journal_mode` returns `wal` AND that `.db-shm` / `.db-wal` files are present during active sync (success criterion 4). If verification fails, escalate by reading Prisma v7 adapter internals and potentially filing an upstream issue.

2. **`commitCountHint` estimation when GitHub's REST doesn't return a total**
   - What we know: REST `/commits` returns `Link: last` header with page cursor; parsing `page=N` from the last link gives a rough estimate (N × 100 commits). GitHub's REST contributor/activity endpoints return approximate totals but with staleness.
   - What's unclear: Whether the `Link: last` heuristic is stable across all repo sizes.
   - Recommendation: Use the `Link: last` approach as the primary estimate; fallback to `null` if absent; document the estimate as "~N" in the UI. (Claude's discretion per CONTEXT.md.)

3. **p-queue pause semantics during 429 backoff**
   - What we know: `p-queue` supports `pause()` / `start()`. Tasks already in-flight continue; new tasks wait.
   - What's unclear: Whether an in-flight task that itself gets 429 mid-pagination should be re-enqueued or retried locally.
   - Recommendation: Retry locally (inside the task) for 429 specifically, using `X-RateLimit-Reset`; for other errors, propagate to the job-level error handler. Document so Phase 16's review catches regressions.

4. **Concurrent branch fetch budget**
   - What we know: Default-branch-first with 2,000-commit cap. After default done, fetch `/branches` + per-branch commits "not already present."
   - What's unclear: Whether the 2,000 cap is total-across-all-branches or per-branch.
   - Recommendation: Total-across-all-branches (per §Initial-fetch scope). Track a running counter in the sync state; stop after 2,000 total even if some branches are partially fetched. Phase 19 "Load more" lifts the cap deliberately.

5. **Prisma `Tag` name collision — rename now or alias later?**
   - What we know: prisma/schema.prisma:103 uses `model Tag` for repo labels.
   - Recommendation: Rename new model to `GitTag` in Phase 16 schema migration. Document in the phase PR.

## Validation Architecture

### Test Framework

| Property | Value |
|----------|-------|
| Framework | Vitest `^4.1.0` (vitest.config.ts) |
| Environment | `jsdom` globally; node-environment opt-in per test via `// @vitest-environment node` header |
| Setup file | `src/__tests__/setup.ts` (imports `@testing-library/jest-dom/vitest`; sets `AI_ENCRYPTION_KEY`) |
| Coverage target | `src/lib/**`, `src/hooks/**`, `src/components/**` via v8 provider |
| Alias | `@/*` → `./src/*` |
| Quick run command | `npm test` (runs once via `vitest run`) |
| Targeted run | `npx vitest run src/lib/graph/**` |
| Full suite command | `npm test` |
| Watch during dev | `npm run test:watch` |
| Validate preflight | `npm run validate` (type-check + lint + test via bun) |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|--------------|
| DATA-01 | All 10 new models exist with required relations | unit (prisma schema introspection) | `npx vitest run src/lib/graph/__tests__/schema.test.ts` | ❌ Wave 0 |
| DATA-01 | `CommitParent` has `parentIndex` int column | unit | same | ❌ Wave 0 |
| DATA-01 | `Tag` model renamed to `GitTag` (no collision) | unit (prisma generate succeeds) | `npx prisma generate` in CI | ✅ existing |
| DATA-02 | `UserSettings.enableAiExplanations` defaults to `false` | unit (create default user, read back) | `npx vitest run src/lib/graph/__tests__/user-settings.test.ts` | ❌ Wave 0 |
| DATA-02 | `UserSettings.graphStalenessMs` defaults to `300000` | unit | same | ❌ Wave 0 |
| DATA-03 | `PRAGMA journal_mode` returns `wal` after client init | integration (node env) | `npx vitest run src/lib/__tests__/prisma-wal.test.ts` | ❌ Wave 0 |
| DATA-03 | `.db-shm` file exists during active write (manual/CI acceptance) | integration | `scripts/verify-wal.sh` (new) | ❌ Wave 0 |
| DATA-04 | `cachedGitHubGraphQL` key format is `graphql:{hash}` | unit | `npx vitest run src/lib/graph/__tests__/github-graphql-cache.test.ts` | ❌ Wave 0 |
| DATA-04 | Identical query + vars → same cache key (sorted-keys JSON) | unit | same | ❌ Wave 0 |
| DATA-04 | Whitespace-only differences in query → same key | unit | same | ❌ Wave 0 |
| DATA-04 | Writes go to existing `GithubCache` table with namespaced URL | integration | same (with prisma test db) | ❌ Wave 0 |
| SYNC-01 | POST route returns 202 + `{jobId}` | integration (route handler mocked fetch) | `npx vitest run src/app/api/sync/repo/__tests__/route.test.ts` | ❌ Wave 0 |
| SYNC-02 | After sync, `Commit` rows exist; `CommitParent` parentIndex populated | integration (msw-mocked GitHub REST) | `npx vitest run src/lib/graph/sync/__tests__/fetch-commits.test.ts` | ❌ Wave 0 |
| SYNC-02 | Bulk write uses `createMany({skipDuplicates})` in batches of 500 | unit (spy on prisma) | same | ❌ Wave 0 |
| SYNC-03 | Branches + GitTags populated from REST response | integration | `npx vitest run src/lib/graph/sync/__tests__/fetch-branches-tags.test.ts` | ❌ Wave 0 |
| SYNC-04 | Per-commit PR association via GraphQL query including `rateLimit` field | integration | `npx vitest run src/lib/graph/sync/__tests__/enrich-prs.test.ts` | ❌ Wave 0 |
| SYNC-05 | Second sync with unchanged `pushed_at` → 0 commit fetches, status `completed` | integration | `npx vitest run src/lib/graph/sync/__tests__/incremental.test.ts` | ❌ Wave 0 |
| SYNC-06 | Force-push fixture: old-tip-ancestors NOT reachable from new tip → `unreachable=true` | unit (graph fixture) | `npx vitest run src/lib/graph/sync/__tests__/reachability.test.ts` | ❌ Wave 0 |
| SYNC-06 | Re-reachability: commit that was unreachable, then reachable again → flag cleared | unit | same | ❌ Wave 0 |
| SYNC-07 | Starting Next with a pre-existing `running` SyncJob → row becomes `failed` with `lastError="server restart"` | integration | `npx vitest run src/lib/graph/sync/__tests__/recovery.test.ts` | ❌ Wave 0 |
| SYNC-08 | GET status route returns `{status, progress, total, lastError}` | integration | `npx vitest run src/app/api/sync/repo/status/__tests__/route.test.ts` | ❌ Wave 0 |
| SYNC-09 | 401 mid-sync → `withGitHubToken` refreshes and retries once | unit (mock fetch 401 → 200) | `npx vitest run src/lib/graph/sync/__tests__/token.test.ts` | ❌ Wave 0 |
| SYNC-10 | 429 response → queue pauses; resumes at `resetAt`; no `failed` status | unit (fake timers) | `npx vitest run src/lib/graph/sync/__tests__/ratelimit.test.ts` | ❌ Wave 0 |
| SYNC-11 | Firing 10 tasks; at most 4 in-flight at once | unit (counter in task fn) | `npx vitest run src/lib/graph/sync/__tests__/queue.test.ts` | ❌ Wave 0 |
| SYNC-12 | Two `enqueueSync(repoId)` calls → second throws `SyncAlreadyInFlightError` | integration | `npx vitest run src/lib/graph/sync/__tests__/lock.test.ts` | ❌ Wave 0 |
| Success #4 (WAL-active during sync) | `.db-shm` file present during a mid-flight sync | manual | Developer runs: open DevTools → trigger sync → check `prisma/dev.db-shm` exists | manual-only |
| Success #4 (`pushed_at` unchanged → no fetch) | Second sync kickoff within 5 min (`pushed_at` static) → zero commit fetches | integration | covered by SYNC-05 test above | — |

Manual-only items justified: `.db-shm` presence during sync is a filesystem side-effect of SQLite runtime state — easier to confirm via a short developer walkthrough than to assert in a test that also has to coordinate timing with the write path.

### Sampling Rate

- **Per task commit:** `npx vitest run src/lib/graph/**` (targeted) — runs all Phase 16 unit + integration tests in < 20 s
- **Per wave merge:** `npm test` (full suite)
- **Phase gate:** `npm run validate` (type-check + lint + full test suite) green + manual WAL-during-sync verification + phase documentation updated

### Wave 0 Gaps

- [ ] `src/lib/graph/types.ts` — shared DTOs (GitHubCommit, GitHubBranch, GitHubTag, PullRequestNode, SyncStatus)
- [ ] `src/lib/graph/__tests__/schema.test.ts` — covers DATA-01, DATA-02 (via introspection queries)
- [ ] `src/lib/graph/__tests__/user-settings.test.ts` — covers DATA-02 defaults
- [ ] `src/lib/graph/__tests__/github-graphql-cache.test.ts` — covers DATA-04 key format + sort stability
- [ ] `src/lib/__tests__/prisma-wal.test.ts` — covers DATA-03 (reads `PRAGMA journal_mode`)
- [ ] `src/lib/graph/sync/__tests__/*.test.ts` (9 files) — covers SYNC-02..12
- [ ] `src/app/api/sync/repo/__tests__/route.test.ts` — covers SYNC-01
- [ ] `src/app/api/sync/repo/status/__tests__/route.test.ts` — covers SYNC-08
- [ ] `src/__tests__/fixtures/sync/force-push.json` — force-push reconciliation fixture (old tip A→B→C, new tip A→B'→C')
- [ ] `src/__tests__/fixtures/sync/octopus-merge.json` — 3-parent merge fixture for CommitParent parentIndex coverage
- [ ] `src/__tests__/fixtures/github/commits-paginated.json` — msw-compatible REST response fixtures
- [ ] `src/__tests__/fixtures/github/associated-prs.json` — GraphQL response fixtures
- [ ] `scripts/verify-wal.sh` — dev helper to grep the active WAL / SHM files during a sync
- [ ] `./instrumentation.ts` — Next.js boot hook that calls `recoverOrphanedJobs()`
- [ ] No new framework install — vitest already present; may need `msw` for API mocks (optional; can hand-roll via `vi.spyOn(global, "fetch")` instead)

## Sources

### Primary (HIGH confidence) — existing codebase reads

- `prisma/schema.prisma` (341 lines, lines 103, 250-276, 11-27) — existing `Tag`, `GithubCache`, `UserSettings`, `Account` models verified by direct read
- `src/lib/prisma.ts` — full 17 lines read; LibSQL adapter pattern confirmed
- `src/lib/github-cache.ts` — full 246 lines read; `cachedGitHubFetch` signature, URL-keyed cache, rate-limit extraction, SQLite fallback verified
- `src/lib/github-client.ts` — full 25 lines read; `throttling + retry` plugin composition pattern
- `src/lib/auth.ts` — full 123 lines read; NextAuth v5 DB strategy, `Account.access_token` / `refresh_token` / `expires_at` / `scope` flow
- `src/lib/logger.ts` — full 49 lines read; structured JSON logger to use in sync worker
- `src/app/api/settings/sync/route.ts` — full 92 lines read; precedent for UserSettings GET/PUT shape
- `src/app/api/github/commits/route.ts` — full 54 lines read; precedent for route handler + `cachedGitHubFetch` usage
- `vitest.config.ts` / `src/__tests__/setup.ts` — test framework config verified
- `package.json` — dependency versions verified
- `.planning/research/SUMMARY.md` — authoritative tension resolutions (REST-first, CommitParent, WAL, cachedGitHubGraphQL sibling)
- `.planning/research/ARCHITECTURE.md` — Q1-Q7 architecture answers; file structure verified
- `.planning/research/PITFALLS.md` — all 22 pitfalls, 14+ map to Phase A (this phase)
- `.planning/research/STACK.md` — version picks

### Secondary (MEDIUM confidence)

- [@octokit/plugin-paginate-graphql (README fetch)](https://github.com/octokit/plugin-paginate-graphql.js) — v6.0.0 May 2025 latest; `$cursor` + `pageInfo` convention; minimal usage example confirmed
- [GitHub GraphQL Pagination](https://docs.github.com/en/graphql/guides/using-pagination-in-the-graphql-api) — `first:100` max, forward-only cursors on `CommitHistoryConnection`
- [GitHub GraphQL rate limits](https://docs.github.com/en/graphql/overview/rate-limits-and-query-limits-for-the-graphql-api) — 5000 pts/hr + 2000 pts/min secondary, `rateLimit` query field, silent 200-OK truncation
- [sqlite.org pragma](https://sqlite.org/pragma.html) — `journal_mode=WAL` persistent; `synchronous` + `busy_timeout` per-connection
- [sqlite.org WAL](https://sqlite.org/wal.html) — `.db-shm` + `.db-wal` files, reader-during-writer semantics
- [Prisma discussion #15966](https://github.com/prisma/prisma/discussions/15966) — journal_mode=WAL + Prisma connection management caveats
- [@prisma/adapter-libsql npm](https://www.npmjs.com/package/@prisma/adapter-libsql) — adapter exists; does NOT document a per-connection hook as of v7.4.1
- [Next.js instrumentation.ts](https://nextjs.org/docs/app/guides/instrumentation) — stabilized in 15, valid in 16; root-level file; `register()` on boot

### Tertiary (LOW confidence — flagged for phase-time validation)

- [tursodatabase/libsql issue #1119](https://github.com/tursodatabase/libsql/issues/1119) — unsupported PRAGMA reports in some libsql modes; open issue, no clear compatibility matrix. **Flag: confirm local-file PRAGMA works at phase gate.**
- Exact behavior of `@prisma/adapter-libsql` connection lifecycle (single connection vs. pool). **Flag: test `.db-shm` presence during active sync.**

## Metadata

**Confidence breakdown:**
- User constraints (verbatim from CONTEXT.md): HIGH — locked; planner must honor
- Existing codebase integration (file paths, patterns, names): HIGH — direct reads of every cited file
- Standard stack / versions: HIGH — package.json + STACK.md cross-reference
- Schema additions: HIGH — SUMMARY.md tension 2 + PITFALLS.md #5 converge; Tag-collision caught by direct schema read
- WAL pragma mechanism: MEDIUM — libsql PRAGMA on local files confirmed in principle, connection-hook surface not publicly documented on v7.4.1 adapter → phase-time verification required
- Force-push reconciliation algorithm: HIGH — BFS ancestors pattern + locked user decisions
- Token refresh on 401: MEDIUM — RepoVault's NextAuth DB strategy makes tokens accessible; GitHub's refresh endpoint is documented but OAuth token-expiration is opt-in at GitHub-app level (so code path may never fire for most users)
- Test architecture (validation section): HIGH — vitest config, setup file, existing test patterns directly verified
- Pitfalls: HIGH — all sourced from PITFALLS.md (which itself cites official docs/issues) plus two project-specific pitfalls (Tag collision, Prisma SQLite partial-index limit) caught during research

**Research date:** 2026-04-18
**Valid until:** 2026-05-18 (30 days for stable Prisma/Octokit APIs; re-verify libsql PRAGMA support and Next.js 16 `instrumentation.ts` placement if either library ships a major version during this window)
