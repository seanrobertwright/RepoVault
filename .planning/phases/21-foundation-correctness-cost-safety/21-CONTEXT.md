# Phase 21: Foundation Correctness + Cost Safety - Context

**Gathered:** 2026-07-07
**Status:** Ready for planning

<domain>
## Phase Boundary

Fixes correctness bugs in the v1.2 sync/classifier foundation so Phases 23-24 (GitGowen layout + UI) build on a sound base: no silently truncated commit graphs, working REST token refresh, all GitHub traffic respecting the shared rate-limit queue, and a classifier that cannot double-spend or discard paid results. Scoped to FOUND-01…06 and COST-01…05 from `.planning/milestones/v1.3-REQUIREMENTS.md`, plus one explicitly-approved scope addition (see Scope Boundary below). This is a background-reliability/correctness phase, not a new user-facing feature — most fixes are invisible except where degraded states must surface to the user.

</domain>

<decisions>
## Implementation Decisions

### Rate-limit UX (search/trending — FOUND-05)
- Replace the current silent `return []` fallback (in `src/lib/github.ts` search/trending) with a typed rate-limited result.
- UI shows an inline message in place of the empty-state ("GitHub rate limit hit — try again shortly") **with a live retry-at countdown**, not just a static message.
- This requires the typed result to carry `resetAt` through to the API response, and a small client-side timer to render the countdown.

### Sync pause visibility (FOUND-03/04)
- When the shared queue pauses on a 429/secondary-limit mid-sync, surface this via the existing `lastError` field on `GET /api/sync/repo/[owner]/[name]/status` as an **informational** message (e.g. "Rate limited, resuming at HH:MM").
- `status` stays `"running"` (not `"failed"`) during the pause — `lastError` is repurposed as an informational field in this case, not a hard-failure indicator. Clear it once the queue resumes.
- No schema change — reuses the existing status response shape.

### Cost-safety: single-flight guard (COST-01)
- Classifier single-flight lock mirrors the existing sync single-flight pattern (SYNC-12: SQLite `BEGIN IMMEDIATE`), not an in-memory Set/Map.
- Rationale: consistency with the established pattern, and survives process restarts / multiple server instances — an in-memory guard would not.

### Cost-safety: watchdog strategy (COST-02)
- Fix by **raising the watchdog cutoff** to be ≥ the worst-case queue-pause duration (roughly GitHub's rate-limit window, ~1hr), not by switching to upsert-on-completion.
- Keeps the existing delete-and-retry semantics in `watchdog.ts` — minimal change to the classifier's write path. Do not introduce a new upsert-based completion mechanism for this phase.

### Scope boundary
- Phase 21 is scoped to FOUND-01…06 + COST-01…05 as listed in `.planning/milestones/v1.3-REQUIREMENTS.md`.
- **Explicitly deferred** (not this phase): CSRF/IDOR reads on collections and repo-ownership scoping, `Comparison.repoIds` FK/integrity (no cascade, can silently shrink), and other "Other notable findings" items from the 2026-07-03 review not listed under FOUND/COST.
- **Explicitly pulled IN**: the `Commit.sha` global-PK → fork/upstream collision bug (review item #11: `INSERT OR IGNORE` silently drops shared-history commits when syncing a fork after its upstream, because reachability/classification/layout are all keyed by `sha` alone). Fix: composite `(repoId, sha)` PK propagated to `CommitParent`/`CommitClassification`/`CommitLayout`/`PullRequestCommit`.
  - **Flag for downstream**: this fix has no requirement ID in `.planning/milestones/v1.3-REQUIREMENTS.md` (FOUND-01…06/COST-01…05 don't cover it). Recommend the planner or a follow-up roadmap edit add a `FOUND-07`-equivalent ID so traceability isn't broken. Not resolved during this discussion — noted here for the planner to handle or flag back.

### Verification depth
- Prove these fixes with **Vitest fixtures that simulate the actual failure modes**, not just code-review confidence:
  - process-restart mid-sync (SQLite cache tier rehydration under FOUND-01)
  - REST 401 mid-sync (token refresh under FOUND-02)
  - 429 mid-batch (queue pause/resume under FOUND-04, and classifier watchdog interaction under COST-02)
  - concurrent sync-trigger + manual-classify-trigger on the same repo (single-flight under COST-01)
- Existing test suite (254/254 passing) must stay green throughout.

### Claude's Discretion
- Exact schema/migration mechanics for the `(repoId, sha)` composite PK change (index design, migration script approach — the project has previously hit libSQL/Prisma migration friction; see 17-01 decision in STATE.md).
- Exact wording/styling of the rate-limit inline message and countdown component.
- Whether `FOUND-06` missing-index additions are a separate migration or bundled with the composite-PK migration.
- Internal implementation of `queueFetch`'s reactive 429 catch (FOUND-04) beyond "pause + re-enqueue."

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Bug diagnosis (source of truth for FOUND/COST fixes)
- `.agents/code-reviews/2026-07-03-comprehensive-review.md` §"v1.2 FOUNDATION CORRECTNESS" (items 6-11) — exact file:line locations and root-cause diagnosis for every FOUND/COST bug, including the fork/upstream PK collision (item 11) pulled into this phase's scope.

### Requirements
- `.planning/milestones/v1.3-REQUIREMENTS.md` §"Phase 21 — Foundation Correctness + Cost Safety" — the FOUND-01…06, COST-01…05 requirement text (canonical wording for each fix).
- `.planning/ROADMAP.md` §"Phase 21: Foundation Correctness + Cost Safety" — success criteria and phase sequencing (depends loosely on Phase 20, can overlap Phase 22).

### Code touchpoints referenced during this discussion
- `src/lib/github.ts` (search/trending rate-limit fallback — FOUND-05)
- `src/lib/github-cache.ts` (SQLite cache tier pagination truncation — FOUND-01; reactive 429 handling — FOUND-04)
- `src/lib/graph/sync/token.ts` (REST 401 → token refresh — FOUND-02; env-name already fixed in Phase 20)
- `src/lib/graph/sync/enrich-prs.ts` (GraphQL bypassing shared p-queue — FOUND-03)
- `src/lib/graph/sync/queue.ts` (shared `queue`/`pauseUntil` — FOUND-04 wiring point)
- `src/app/api/sync/repo/[owner]/[name]/status/route.ts` (existing `lastError` field — reused for pause visibility)
- `src/lib/graph/classifier.ts` and `src/lib/graph/classifier/watchdog.ts` (single-flight + watchdog races — COST-01, COST-02)
- `prisma/schema.prisma:362` (`Commit.sha @id` — composite-PK fix, scope addition)
- `python-agent/main.py` `/api/classify-commits` (SHA reconciliation + batch caps — COST-05)

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- SQLite `BEGIN IMMEDIATE` single-flight lock pattern already implemented for sync (SYNC-12, `src/lib/graph/sync/lock.ts`) — reused for the classifier single-flight guard (COST-01) rather than inventing a new mechanism.
- `pauseUntil(resetAtMs)` in `src/lib/graph/sync/queue.ts` already exists and is no-op-safe when already paused — FOUND-04's reactive 429 handling wires into this existing function rather than adding a new pause primitive.
- `lastError` field already exists on the `SyncJob` model and status API response — reused (repurposed as informational during pause) rather than adding a new field.

### Established Patterns
- Dead-but-present types (`GitHubRateLimitedError`, `isRateLimited`) already exist in `src/lib/graph/types.ts` / `src/lib/graph/sync/ratelimit.ts` — FOUND-04 activates these rather than introducing new error types.
- `GitHubUnauthorizedError` already thrown by the GraphQL path and handled by `withGitHubToken` — FOUND-02 makes the REST path throw the same error type on 401, rather than inventing parallel refresh logic.

### Integration Points
- Search/trending UI consumers of `fetchTrendingByTimeWindow`/`searchGitHubRepos` (currently silently receive `[]` on rate-limit) need to handle the new typed result — trace callers from `src/app/api/trending/route.ts` and the search route.
- Sync status polling UI (wherever `GET /api/sync/repo/[owner]/[name]/status` is consumed client-side) needs to render the informational `lastError` distinctly from a real failure state.

</code_context>

<specifics>
## Specific Ideas

No specific visual/product references — this is a background-reliability phase. The main "I want it like X" moment was the explicit choice to keep pause/rate-limit surfacing lightweight (reuse existing fields, no new UI infrastructure) rather than building dedicated rate-limit UI components ahead of Phase 24's GRAPH-12 (which will need fuller rate-limit UI treatment for the graph itself).

</specifics>

<deferred>
## Deferred Ideas

- CSRF/IDOR reads (collections routes ownership scoping, repo ownership scoping on star/fork/collections GETs) — review item flagged "STILL LIVE" but not in FOUND/COST; deferred to a future security-hardening pass.
- `Comparison.repoIds` plain-JSON-string integrity (no FK/cascade, silently shrinks on repo delete, parse can throw) — deferred, not in FOUND/COST.
- Full rate-limit UI treatment for the commit graph itself (retry-at banners, degraded-state theming) — that's GRAPH-12, explicitly scoped to Phase 24, not duplicated here.

</deferred>

---

*Phase: 21-foundation-correctness-cost-safety*
*Context gathered: 2026-07-07*
