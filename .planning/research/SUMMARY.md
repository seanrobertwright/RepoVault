# Research Summary — GitGowen v0.1 (Milestone v1.2)

**Synthesized from:** STACK.md, FEATURES.md, ARCHITECTURE.md, PITFALLS.md
**Date:** 2026-04-18
**Overall confidence:** HIGH

---

## Executive Summary

GitGowen v0.1 ships a per-repo, read-only commit graph at `/repo/[owner]/[name]/graph` rendered with Pixi.js v8 WebGL, synced via a **REST-first / GraphQL-for-enrichment** pipeline into SQLite, with AI classification routed through the existing Python AI Scout agent. The 2026 commit-graph landscape has converged on a single visual grammar (colored lane dots + curved merge strokes + floating ref chips + right-side drawer); the actual differentiator is always-on AI classification plus synthwave theming. The approach is additive, zero-external-services, and conforms to PROJECT.md constraints (read-only, local-only SQLite, no real-time push). Three dominant risks are all manageable with known patterns: GraphQL point-budget exhaustion (resolved by REST-first), layout non-determinism and octopus merges (resolved by a hand-rolled lane-packer with `CommitParent` join table and persisted layout), and Pixi WebGL-context leaks under Next.js Fast Refresh (resolved by AbortController + full-options destroy pattern).

---

## Key Tension Resolutions

### 1. Bulk commit sync transport → REST-first; GraphQL for enrichment only

PITFALLS is grounded in real GitHub cost mechanics — nested connections multiply cost, the 2000-pts/min secondary limit returns **200-OK with partial data** (silent truncation), and REST `/repos/{owner}/{repo}/commits?per_page=100` is ~50× cheaper per commit in practice (10k commits = ~100 requests = ~2% of hourly REST budget). STACK's GraphQL recommendation survives but is scoped: use GraphQL only for per-commit enrichment where single-commit cost is trivial.

**Authoritative split:**

| Use case | Transport |
|---|---|
| Bulk commit history (full + incremental) | **REST** `/commits?per_page=100[&since=]` via `cachedGitHubFetch` |
| Branches / tags list | **REST** |
| Cheap ref-tip staleness probe | **REST** `/repos/:o/:n` → `pushed_at` + `default_branch` (ETag 304 free) |
| Per-commit PR association | **GraphQL** `commit(oid:){ associatedPullRequests(first:1) }` |
| Commit file list + stats (drawer-open) | **REST** `/commits/{sha}` |
| v0.2+ viewport enrichment (PR chip, check status) | **GraphQL** batched per-viewport (≤500 visible) |

### 2. Commit parent storage → explicit `CommitParent` join table with `parentIndex`

Octopus merges (N>2 parents — e.g., Linux, Chromium) are non-negotiable. `parentIndex INT` (0 = first parent / trunk, 1+ = merged-in) preserves git's first-parent distinction that the pvigier-style lane-packer requires. Referential integrity needs `onDelete: Cascade` for force-push reachability reconciliation. Bulk upsert efficiency — `createMany({skipDuplicates:true})` only works on *explicit* M-N tables. v0.2 ancestor/descendant highlighting and reachability queries need `WHERE parentSha = ?` which JSON arrays force into full-table scans.

```prisma
model CommitParent {
  childSha    String
  parentSha   String
  parentIndex Int               // 0 = first parent (trunk), 1+ = merged-in
  child       Commit @relation("child",  fields: [childSha],  references: [sha], onDelete: Cascade)
  parent      Commit @relation("parent", fields: [parentSha], references: [sha], onDelete: Cascade)
  @@id([childSha, parentSha])
  @@index([parentSha])
  @@index([childSha, parentIndex])
}
```

---

## Stack Picks (Final)

| Area | Pick | Version |
|---|---|---|
| DAG layout | Hand-rolled pvigier-style pure-TS (~200–400 LOC) | n/a |
| WebGL renderer | `pixi.js` | `^8.13.0` |
| Pixi React bindings | `@pixi/react` (inside `'use client'` + `dynamic({ssr:false})`) | `^8.0.5` |
| Pan/zoom | `pixi-viewport` | `^6.x` |
| GitHub GraphQL (enrichment) | `@octokit/graphql` + `@octokit/plugin-paginate-graphql` | `^8` / `^5` |
| GitHub REST (bulk) | existing `@octokit/rest` via `cachedGitHubFetch` — no new install | current |
| Concurrency limiter | `p-queue` (2–4 concurrent GitHub calls) | `^8.x` |
| Background sync | SQLite `SyncJob` + `queueMicrotask` (NO Redis / NO external daemon) | n/a |
| Commit parents | `CommitParent` M-N join w/ `parentIndex` | n/a |
| Optional culler | `@pixi-essentials/cull` (install only if profiling shows need) | `^2.x` |

Single install command:

```bash
npm i pixi.js@^8.13.0 @pixi/react@^8.0.5 pixi-viewport@^6 @octokit/graphql@^8 @octokit/plugin-paginate-graphql@^5 p-queue@^8
```

---

## Table-Stakes Features (v0.1 must-haves)

- Graph page at `/repo/[owner]/[name]/graph` with tab-nav entry
- Columnar lanes + colored dots + curved merge strokes (Pixi canvas)
- Commit rows beside lanes (short SHA, subject, author, avatar/initials, relative date) — DOM for a11y
- Click → slide-in drawer (reuse v1.1 pattern): full message, author, parents, files, stats, type + domain badges, copy-SHA
- Pan (drag) + zoom (wheel/pinch) via `pixi-viewport`
- Viewport virtualization (only visible commits + overscan; target ≤500 Pixi objects at once)
- Branch chips floating near HEAD, lane-colored; pin default branch to leftmost lane
- Tag chips visually distinct (triangle or color family)
- Author avatars with initials fallback; deduped by login; `?s=32`
- **AI classification type badge** inline on each row (core differentiator)
- Loading skeleton with progress count; error states (network, rate-limit + retry-at, empty repo)
- Theme-token → Pixi color mapping (all 6 synthwave themes)
- Esc closes drawer; selected-SHA in URL (`?c=sha`) as forward-compat slice of v0.4

---

## Differentiators (v0.1 nice-to-haves if cheap)

- Hover tooltip on commit dot (subject + author + date)
- `enableAiExplanations` setting, **default OFF** → on-demand 1-line summary when drawer opens (never batched)
- Copy-SHA button in drawer
- Ref tooltip on branch/tag chip hover (only if GraphQL data already present; skip ahead/behind)

---

## Anti-Features (Explicit v0.1 Boundaries with PROJECT.md citations)

| Anti-feature | Boundary citation |
|---|---|
| Any write action (rebase/cherry-pick/revert/merge/checkout/push/stage) | **PROJECT.md**: "Read-only, GitHub API-driven." Hard out. |
| Filters (author/date/class/path) | Locked to **v0.2** |
| Full-text commit search | Locked to **v0.2** |
| SHA-prefix jump-to-commit | Deferred to **v0.2** |
| PR overlay (PR-head chips) | Locked to **v0.2** |
| Classification-as-color (recolor dots) | Locked to **v0.2** (v0.1: lane-color = branch, badge = class) |
| Multi-repo / global swim-lane graph | **v0.3** |
| Animations / transitions | **v0.4** |
| Keyboard navigation (j/k) | **v0.4** |
| Full shareable URL (zoom + pan + filters) | **v0.4** (v0.1 ships only `?c=sha` slice) |
| Full diff viewer in drawer | Link out to **v1.1** file viewer, don't rebuild |
| CI/check-status badges | Out of v0.1 |
| Live webhook updates | **PROJECT.md**: no real-time push |
| Multi-user / team | **PROJECT.md**: personal tool, local only |
| Mobile app | **PROJECT.md**: desktop-browser target |
| Deployment infrastructure / hosted queue | **PROJECT.md**: local only |

### AI Taxonomy (final)

- **Types** (one required): `feat, fix, refactor, perf, docs, test, build, ci, chore, security, revert` (revert detected by prefix, skips AI; Merge commits passively labeled)
- **Domains** (0-to-many): `auth, db, ui, api, infra` (original `build` domain → `infra` to avoid collision with the `build` type)
- `temperature=0`, pinned model, cached per-SHA forever (`classifyingVersion` constant bumps force re-classify)
- Batch 20 commits per LLM call; Next.js pushes to Python agent (not polled)

---

## Architecture One-Pager

### Integration surface (all additive; no existing module replaced)

- **New dirs:** `src/lib/graph/` (framework-free engine + sync), `src/components/graph/` (Pixi client), `src/app/(viewer)/[owner]/[repo]/graph/` (RSC page + loading/error), `src/app/api/repos/[owner]/[name]/graph/`, `src/app/api/sync/repo/[owner]/[name]/{route.ts, status/route.ts}`
- **Modified (append-only):** `prisma/schema.prisma` (new models + `Repo` relations + `UserSettings` fields), `src/app/(viewer)/[owner]/[repo]/layout.tsx` (tab-nav link), `python-agent/main.py` (new `/api/classify-commits` endpoint), `package.json` (deps above)
- **Reused unchanged:** `src/lib/github-client.ts`, `src/lib/github-cache.ts`, `src/lib/auth.ts`, `src/lib/prisma.ts`, `src/lib/logger.ts`, existing `/api/github/commits`, v1.1 slide-in drawer, v1.1 file viewer

### New Prisma models

`Commit`, `CommitParent` (tension 2), `Branch`, `Tag`, `PullRequest`, `PullRequestCommit`, `CommitClassification`, `CommitLayout` (persists `x/y/laneIdx` for deterministic resync — pitfall 4), `SyncState` (per-repo, `lastSyncedTipSha`), `SyncJob` (per-attempt status/progress/lastCursor/error).

`UserSettings` additions: `enableAiExplanations Boolean @default(false)`, `graphStalenessMs Int @default(300000)`.

### Sync flow

```
POST /api/sync/repo/:o/:n → syncJob.create({status:"queued"}) → queueMicrotask(runSync) → 202 {jobId}

runSync (same Node process):
  REST probe /repos/:o/:n → pushed_at + default_branch (304 free via ETag)
  If pushed_at ≤ syncState.lastIncrementalAt → completed, exit
  Else: REST /commits?per_page=100[&since=lastSyncDate]
  Per page: transform → createMany(skipDuplicates) + commitParent.createMany in $transaction (batch 500)
  REST branches + tags
  classifier.classifyPending() → POST /api/classify-commits to python-agent (batches of 20, p-map concurrency 4)
  syncState.upsert; syncJob.update({status:"completed"})
```

### First-view flow

RSC `page.tsx` loads Prisma data → passes as JSON prop to `'use client'` `<CommitGraphPanel>` (dynamic-imported, `ssr:false`) → react-query `initialData` (zero first-paint fetch) → `useGraphLayout()` memoized pure TS → Pixi scene mounted imperatively under `pixi-viewport` → virtualized commit nodes (viewport rect + overscan).

### Four core patterns

1. Stale-While-Revalidate at DB layer
2. Route-handler-triggered in-process orchestrator (no external worker; `recovery.ts` marks orphaned `running` jobs `failed` on startup)
3. Pure TS layout engine (no Pixi/React imports in `src/lib/graph/layout/`)
4. Server-boundary JSON hand-off (RSC → client prop)

---

## Top 10 Pitfalls with Phase Assignment

Phase legend: **A**=data layer · **B**=classifier · **C**=layout engine · **D**=Pixi UI

1. **GraphQL point budget exhaustion (silent 200-OK partial data)** — REST-first for bulk; GraphQL only for enrichment; include `rateLimit{cost,remaining,resetAt,nodeCount}` in every GraphQL query; assert cost<10 in review; p-queue cap concurrency 2–4. **Phase A.**
2. **Force-push orphans stale commits → ghost branches** — `SyncState.lastSyncedTipSha` + walk-until-known-SHA; mark unreachable-only-from-old-tip `unreachable=true`; UI default hide, toggle "Show rewritten history". **Phase A + Phase D.**
3. **Prisma N+1 upsert → `SQLITE_BUSY`** — `PRAGMA journal_mode=WAL` + `synchronous=NORMAL` + `busy_timeout=5000` verified per-connection; batched `$transaction` of 500 or `$executeRaw` multi-row insert. **Phase A.**
4. **Non-deterministic layout → graph reshuffles on resync** — tiebreakers `(committerDate DESC, sha ASC)`; first-parent-follows-trunk; persist `CommitLayout`; Vitest snapshot test bit-identical across runs. **Phase C (design constraint, not polish).**
5. **Pixi WebGL context leaks across Next.js Fast Refresh** — AbortController-in-`useEffect` for async `app.init()`; `app.destroy(true, {children:true, texture:true, textureSource:true})` — ALL options; dynamic import `ssr:false`; avoid `Graphics.clear()+redraw` (v8 leak #11550) — prefer sprite atlas for dots. **Phase D (first canvas-mount PR).**
6. **Octopus merges (N>2) crash or hide edges** — `CommitParent` w/ `parentIndex` (tension 2); layout reserves `max(N,2)` lane-width; fixture with 3-parent merge; runtime assert `parents.length >= 1`. **Phase A + Phase C.**
7. **Orphan branches / dangling commits invisible or crash** — sync all refs (heads + tags + PR `headRefOid` open+merged); multi-root layout (weakly-connected components in separate bands); UI badges "no common ancestor" and "PR from deleted branch". **Phase A + C + D.**
8. **AI classifier cost runaway + non-deterministic labels** — cache per SHA forever; `temperature=0`; pinned model; `classifyPending()` filters `classification: null`; watchdog resets stuck rows > 5 min; batch 20; daily cap; `enableAiExplanations` default OFF. **Phase B.**
9. **Sync/query race → truncated graph mid-sync** — `SyncState.status` + `SyncJob` inspectable; `BEGIN IMMEDIATE` single-flight lock (SQLite's `FOR UPDATE`); UI: `syncing AND count<expected` → progress+stream; `INSERT OR IGNORE` for appends. **Phase A + Phase D.**
10. **SSR/hydration mismatch (canvas-in-RSC, locale dates, Math.random IDs)** — graph subtree always `'use client'` + `dynamic({ssr:false, loading:<GraphSkeleton/>})`; `React.useId()`; dates ISO on server / format on client; graph data fetched client-side via react-query. **Phase D (first graph-route PR).**

**Also assigned:** Avatar storm (D: dedupe by login, `?s=32`, lazy); NextAuth token expiry mid-sync (A: refresh-on-401 + tokens in DB `Account`); Re-render-everything pan/zoom (D: mutate Pixi scene imperatively; React owns only overlays); Reusing REST ETag cache for GraphQL (A: sibling `cachedGitHubGraphQL` with query-body-hash keys — **do not** layer onto `cachedGitHubFetch`).

---

## Suggested Phase Order with Dependency Rationale

- **Phase A — Data layer foundation** (schema + REST bulk sync + GraphQL enrichment client + token lifecycle + WAL + `queueMicrotask` orchestrator + recovery + force-push reconciliation).
  Rationale: everything depends on schema + sync worker. A1 (schema + DTO types + GraphQL client module) lands first and unblocks C in parallel. A2 (full sync worker) follows.

- **Phase B — AI classifier pipeline** (Python `/api/classify-commits` endpoint + Next.js `classifier.ts` with batching + watchdog + `AIUsage` logging).
  Rationale: unblocks as soon as Phase A1 schema exists. Can run in parallel with C and D.1 using a seed script. Isolates Node↔Python boundary to one HTTP contract.

- **Phase C — Pure TS layout engine** (topo-sort + lane assignment + edge routing + persistence to `CommitLayout`).
  Rationale: hardest algorithmic component. Starts Day 0 in parallel with A1 using DTO types. Fixture-driven (no DB needed).

- **Phase D — Pixi.js UI** (stage + viewport + virtualization + inspector + tab + API route + graph `page.tsx`).
  Rationale: integration phase; requires A2, B, and Phase C outputs. D.1 (Pixi shell with fixtures) can start once C publishes types; D.2 (viewport/virtualization/inspector) follows; D.3 finalizes integration.

**Parallelization wins:** A1+C on Day 0 (biggest schedule lever); B unblocks after A1 with seed script; D.1 unblocks after C; D is serial integration last.

---

## Open Questions Flagged for Phase Planning

1. Incremental-sync cadence (tab-open? 5-min interval? on-demand?) — Phase A UX review.
2. Layout persistence invalidation on `unreachable=true` — lock-and-append vs recompute. Phase C research-phase.
3. 2000-commit initial-render cap — setting, hard limit, or scroll-triggered? Phase D UX.
4. WebGPU opt-in — v0.4 polish, not v0.1 blocker.
5. Classifier prompt shape — Phase B spec (not a blocker for phase structure).
6. Type `build` vs domain `infra` naming — resolved here, confirm at Phase B scoping.

---

## Confidence Assessment

| Area | Confidence | Notes |
|---|---|---|
| Stack | HIGH | Versions/compat verified vs official Pixi/Next/Octokit/Prisma docs; d3-dag rejection backed by its own issue #68 |
| Features | HIGH | Competitor analysis comprehensive; type taxonomy HIGH, domain taxonomy MEDIUM (reality-check Phase B) |
| Architecture | HIGH | Integration surfaces verified by direct reads of existing files; tension 2 resolved against ARCHITECTURE's recommendation |
| Pitfalls | HIGH | All 22 sourced from official docs or public issue trackers |

**Overall: HIGH.** Tensions resolved, scope boundaries cited, phase ordering maps to dependencies.

---

*Last updated: 2026-04-18*
