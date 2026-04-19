# Phase 16: Data Layer + Sync Foundation - Context

**Gathered:** 2026-04-18
**Status:** Ready for planning

<domain>
## Phase Boundary

Land the Prisma schema additions and the in-process sync worker that populates `Commit`, `CommitParent`, `Branch`, `Tag`, `PullRequest`, `PullRequestCommit`, `CommitClassification`, `CommitLayout`, `SyncState`, and `SyncJob` for a single repo on demand — plus the two new `UserSettings` fields (`enableAiExplanations`, `graphStalenessMs`). Transport split is REST-first for bulk history/branches/tags, GraphQL only for per-commit `associatedPullRequests(first:1)`. All supporting machinery (WAL pragmas, `cachedGitHubGraphQL`, `p-queue`, single-flight `BEGIN IMMEDIATE` lock, 401 refresh, 429 backoff, startup recovery of orphaned `running` jobs) ships here. The graph UI, commit drawer, and Settings UI for the two new fields are explicitly Phase 19; the AI classifier pipeline is Phase 17.

</domain>

<decisions>
## Implementation Decisions

### Sync trigger policy
- Auto-sync on graph-tab open when data is missing or older than `graphStalenessMs` (mirrors Phase 11's dashboard auto-sync). Stale data renders immediately; worker advances in background.
- Manual "Re-sync" button always available in the panel header (matches Phase 11 precedent).
- No periodic polling while the tab is open — one kickoff per open, no timers.
- First visit (no local data) shows a blocking progress skeleton with a live-updating commit count until the first sync completes (GRAPH-02 spec — no partial-render-during-sync).
- Scope: worker touches commits / branches / tags / PRs only. It does **not** write back to the `Repo` row (pushed_at / default_branch / stars). The REST probe reads those for the staleness gate; Phase 11's auto-sync keeps owning Repo metadata freshness.

### Staleness settings surface
- `graphStalenessMs` defaults to `300000` (5 min) in the schema (DATA-02).
- Phase 19's SETTING-02 will expose a preset dropdown mirroring Phase 11's `syncInterval` style: `1 min / 5 min (default) / 15 min / 1 hour / Never`. **"Never"** means tab-open never triggers a sync; only the manual button does. The worker must honor `graphStalenessMs: 0` (or a sentinel) as "never auto-sync" even though the Settings UI itself is in Phase 19.
- Phase 16 writes the schema field and reads it in the trigger logic. No Settings UI change in this phase.

### Progress reporting (`GET /api/sync/repo/[owner]/[name]/status`)
- `progress` = count of `Commit` rows persisted so far.
- `total` = GitHub's reported commit count when known (populates after the first page returns `X-Total-Count` or equivalent heuristic — otherwise `null` / best-effort estimate).
- `status` = `queued | running | completed | failed` (per SYNC-08).
- `lastError` = human-readable error string persisted on the `SyncJob` row, cleared only on the next successful run.
- Inline panel-header indicator ("⟳ Syncing — 342 / ~1,200 commits") consumes this — the status API is the single source of truth for both the skeleton-view count and the post-first-view overlay.

### Error + pause visibility
- **Network / 500 / generic failure**: Phase 11-style toast on failure **plus** a dismissible inline banner in the graph panel header showing `lastError` with a "Retry" button. `lastError` persists on `SyncJob` so the banner re-renders on tab re-open until sync succeeds.
- **401 token expiry**: silent refresh-on-401 then resume (SYNC-09). User sees nothing.
- **429 / `X-RateLimit-Remaining=0`**: progress indicator flips to "Paused until HH:MM (rate limit)" instead of a hard failure; worker auto-resumes at `X-RateLimit-Reset`. Not a `failed` status — still `running` with a human-readable `lastError` explaining the pause.
- No auto-retry beyond rate-limit backoff: on transient failures the job goes `failed` and user hits "Retry" (keeps behavior predictable and avoids compounding pain during real outages).

### Initial-fetch scope (capping behavior)
- **Cap initial sync at 2,000 commits** from the default branch (matches GRAPH-14's smooth target). Phase 19 will surface a "Load 2,000 more" affordance that triggers an extended sync; for Phase 16 the data layer must support being called with an explicit cap.
- **Branch scope**: default branch first via REST `/commits?sha={default_branch}`. After that completes, the worker pulls `/branches` and `/tags`, and for each branch tip fetches any commits not already present (bounded by the same 2,000-commit budget across branches). This yields a useful graph fast without N× fanning out concurrently.
- **`commitCountHint`**: persist the repo's total commit count (from GitHub's reported count or an estimate) on the `SyncState` row so the UI can render "Showing 2,000 of ~5,400 commits". Add this field explicitly to the schema.
- **Incremental re-sync**: REST `?since={lastIncrementalAt}` for new commits **plus** walking parents back from `SyncState.lastSyncedTipSha` for force-push reconciliation (SYNC-05 / SYNC-06). Unchanged repos cost one ETag-304 probe.
- **"Load more"** (user-initiated beyond the cap): fetches the next N older commits by walking backward from the oldest locally-known commit's parents. Data layer exposes this as a parameter; UI is Phase 19.

### Unreachable commit retention (force-push reconciliation)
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

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Milestone intent + research
- `.planning/PROJECT.md` — Read-only + local-only constraints that scope this entire milestone.
- `.planning/ROADMAP.md` §"Phase 16" — Phase goal, description, success criteria, dependencies, parallelization notes.
- `.planning/REQUIREMENTS.md` §"Data Layer (Phase A)" + §"Commit Sync (Phase A)" — DATA-01..04 and SYNC-01..12 full text.
- `.planning/research/SUMMARY.md` — Authoritative tension resolutions (REST-first vs GraphQL, `CommitParent` join table, WAL pragmas, Pixi leak pattern). Pitfalls #1, #2, #3, #6, #7, #9 apply directly to this phase.
- `.planning/research/ARCHITECTURE.md` — Integration surfaces (new dirs, modified files, reused modules).
- `.planning/research/STACK.md` — Version picks (`@octokit/graphql@^8`, `@octokit/plugin-paginate-graphql@^5`, `p-queue@^8`).
- `.planning/research/PITFALLS.md` — Deep rationale behind decisions locked in SUMMARY.md.

### Existing codebase patterns (reuse, do not rebuild)
- `src/lib/github-cache.ts` — Pattern for the new `cachedGitHubGraphQL` sibling helper. Do **not** layer GraphQL onto `cachedGitHubFetch`; write a parallel module with `hash(query + vars)` keys.
- `src/lib/prisma.ts` — Existing LibSQL adapter setup; WAL pragmas need to be applied on every connection via this module (or an adjacent connection helper).
- `prisma/schema.prisma` — Existing `UserSettings` model (lines 262–276) to extend with the two new fields. Existing `GithubCache` (lines 250–260) and `AIUsage` (lines 319–328) models stay untouched.
- `.planning/phases/11-sorting-and-auto-github-sync/11-CONTEXT.md` — Phase 11's sync UX precedent (auto-sync on dashboard load, stale-while-revalidate, toast-on-failure, preset dropdown for staleness). This phase mirrors that pattern at the per-repo granularity.
- `.planning/codebase/CONVENTIONS.md` — Naming, error handling, import order. Follow existing conventions.
- `.planning/codebase/STRUCTURE.md` §"Where to Add New Code" — New services go in `src/lib/`, new API routes in `src/app/api/`.

### New code locations (per SUMMARY.md architecture)
- New dirs to create: `src/lib/graph/` (framework-free engine + sync), `src/app/api/sync/repo/[owner]/[name]/route.ts`, `src/app/api/sync/repo/[owner]/[name]/status/route.ts`.
- Modifications: `prisma/schema.prisma` (append-only), `src/lib/prisma.ts` (WAL pragmas on connect), `package.json` (deps).

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `cachedGitHubFetch` (`src/lib/github-cache.ts`) — ETag-conditional fetcher with LRU + SQLite-backed cache + rate-limit metadata extraction. Use directly for all REST calls in the sync worker; the rate-limit fields already surface what SYNC-10 needs.
- `GithubCache` Prisma model — existing persistent cache table. `cachedGitHubGraphQL` writes to the same table with a namespaced URL-equivalent key (e.g., `graphql:{hash}`) rather than introducing a second cache model.
- `@octokit/plugin-throttling` + `@octokit/plugin-retry` — already installed; can be composed with the new `@octokit/graphql` instance as a starting point for rate-limit / retry handling so we don't rebuild that from scratch.
- `prisma.ts` singleton pattern — extend in place; don't introduce a second client.
- `AIUsage` model — Phase 17 will write to this; Phase 16 does not touch it but schema migration must not disturb it.
- `UserSettings.syncInterval` + `lastSyncedAt` fields — precedent for adding `enableAiExplanations` and `graphStalenessMs` alongside them in the same model.
- `logger.ts` / `console.error("ROUTE_OPERATION error:", error)` convention — use for sync worker logging.

### Established Patterns
- API routes use `NextResponse.json({ error: "..." }, { status })` with auth check first (`requireAuth()` / `auth()`).
- Prisma access via `import { prisma } from "@/lib/prisma"`.
- `"use client"` / server-component split — irrelevant here; sync worker is server-only.
- 2-space indent, double quotes, semicolons, PascalCase for types, camelCase for functions.
- Staleness-based auto-sync with manual button + toast on failure is the proven Phase 11 pattern being reused.

### Integration Points
- **Prisma schema**: append `Commit`, `CommitParent`, `Branch`, `Tag`, `PullRequest`, `PullRequestCommit`, `CommitClassification`, `CommitLayout`, `SyncState`, `SyncJob` plus `commitCountHint` on `SyncState`. Extend `UserSettings` with `enableAiExplanations Boolean @default(false)` and `graphStalenessMs Int @default(300000)`. Add `Repo` relations to the new commit/branch/tag/PR models.
- **Prisma client boot**: `src/lib/prisma.ts` (or adjacent) must apply `PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=5000` on every connection via the LibSQL adapter's init hook.
- **New API routes**: `POST /api/sync/repo/[owner]/[name]` (202 + jobId) and `GET /api/sync/repo/[owner]/[name]/status` ({status, progress, total, lastError}).
- **Startup recovery**: `recovery.ts` module called from Next.js instrumentation / bootstrap so orphaned `running` `SyncJob` rows get marked `failed` on every cold start.
- **NextAuth session**: existing `auth()` + `Account` table holds the GitHub access token and refresh token — 401-refresh path reads/writes here (SYNC-09).

</code_context>

<specifics>
## Specific Ideas

- Phase 11's `syncInterval` preset dropdown (1h / 6h / 1d / 3d / 7d / Never) is the UX template the Phase 19 Settings UI for `graphStalenessMs` will mirror — at per-repo-graph cadence (1 min / 5 min / 15 min / 1 hour / Never). Phase 16 must honor the "Never" sentinel in the trigger logic.
- "⟳ Syncing — 342 / ~1,200 commits" in the panel header is the target indicator copy; during rate-limit pause it flips to "⏸ Paused until 14:32 (rate limit)". The progress API must emit enough data to render both without additional polling elsewhere.
- `commitCountHint` on `SyncState` exists specifically so Phase 19's cap indicator can say "Showing 2,000 of ~5,400 commits" on first paint — add this field in Phase 16's migration even though only Phase 19 reads it.

</specifics>

<deferred>
## Deferred Ideas

- **Scheduled auto-purge of unreachable commits** — rejected for v0.1 (keep forever). Revisit as a backlog item if DB size ever becomes a concern.
- **User-configurable initial-fetch cap** (preset dropdown 500 / 2,000 / 10,000 / Unlimited) — rejected for v0.1. The 2,000-commit cap is hard-coded; revisit if users hit it often.
- **Periodic polling while graph tab is open** — rejected for v0.1. Stale threshold is per-tab-open only.
- **Opportunistic `Repo` row refresh during graph sync** — rejected; Phase 11's auto-sync owns that surface.
- **Depth-limited initial fetch by date (last 6 months)** — considered and rejected in favor of a commit-count cap.
- **All-branches-in-parallel initial fetch** — rejected; default-branch-first is simpler and covers 90% of the use case.
- **PR overlay / PR-head chips / second-and-third associated PRs per commit** — locked to v0.2 per REQUIREMENTS.md.
- **Private repo access edge cases / 403 UI** — assumed in-scope at token level (existing NextAuth scopes); any explicit UI for private-repo-denied is Phase 19's concern.
- **Daily cost cap for classifier** — Phase 17 concern; mentioned in pitfalls but not a Phase 16 decision.

</deferred>

---

*Phase: 16-data-layer-sync-foundation*
*Context gathered: 2026-04-18*
