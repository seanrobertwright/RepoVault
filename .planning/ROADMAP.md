# Roadmap: RepoVault

## Milestones

- v1.0 Polishing -- Phases 1-6 (shipped 2026-03-22)
- v1.1 UI Consistency -- Phases 7-15 (paused 2026-03-25, Phase 15 at 9/10 plans)
- v1.2 GitGowen -- Phases 16-19 (in progress, started 2026-04-18)

## Phases

<details>
<summary>v1.0 Polishing (Phases 1-6) -- SHIPPED 2026-03-22</summary>

- [x] Phase 1: Cleanup and Quick Wins (3/3 plans) -- completed 2026-03-16
- [x] Phase 2: Trending Inline Actions (3/3 plans) -- completed 2026-03-16
- [x] Phase 3: Embedded GitHub Views (3/3 plans) -- completed 2026-03-16
- [x] Phase 4: Polish and Viewer Completion (3/3 plans) -- completed 2026-03-16
- [x] Phase 5: Update Trending Repos and AI Scout (4/4 plans) -- completed 2026-03-16
- [x] Phase 6: Repo Shopping Cart (6/6 plans) -- completed 2026-03-17

Full details: `.planning/milestones/v1.0-ROADMAP.md`

</details>

<details>
<summary>v1.1 UI Consistency (Phases 7-15) -- PAUSED 2026-03-25 (Phase 15 at 9/10 plans)</summary>

- [x] Phase 7: Infrastructure Fixes (2/2 plans) -- completed 2026-03-22
- [x] Phase 8: In-Pane File Viewer (3/3 plans) -- completed 2026-03-22
- [x] Phase 9: Viewer Consistency and Card Styling (2/2 plans) -- completed 2026-03-23
- [x] Phase 10: TheGridCN UI Refactor and Theming (6/6 plans) -- completed 2026-03-24
- [x] Phase 11: Sorting and Auto GitHub Sync (4/4 plans) -- completed 2026-03-24
- [x] Phase 12: Configurable Glow Intensity (2/2 plans) -- completed 2026-03-24
- [x] Phase 13: Robust Documentation (3/3 plans) -- completed 2026-03-25
- [x] Phase 14: Login Screen Refactor (3/3 plans) -- completed 2026-03-25
- [~] Phase 15: GitHub Viewer Tabs, User Vault, AI & Security (9/10 plans) -- paused 2026-03-25

Pending v1.1 work can be revisited via `/gsd:audit-milestone` or `/gsd:complete-milestone`.

</details>

### v1.2 GitGowen (In Progress)

**Milestone Goal:** Ship GitGowen v0.1 — a gorgeous, read-only per-repo commit graph at `/repo/[owner]/[name]/graph` powered by a REST-first/GraphQL-for-enrichment sync pipeline into SQLite, AI commit classification via the existing Python Scout agent, a deterministic pure-TS layout engine, and a Pixi.js v8 WebGL renderer with pan/zoom that scales smoothly to 2,000+ commits across all 6 synthwave themes.

- [x] **Phase 16: Data Layer + Sync Foundation** - New Prisma models, WAL pragmas, REST-first bulk commit sync + GraphQL PR enrichment, force-push reconciliation, token refresh, and single-flight sync orchestration (completed 2026-04-21)
- [x] **Phase 17: AI Commit Classifier** - Python `/api/classify-commits` endpoint, deterministic batched classification (types + domains), watchdog, cost controls, and opt-in explanations setting (completed 2026-04-21)
- [ ] **Phase 18: Pure-TS Layout Engine** - Deterministic first-parent-trunk lane-packer with octopus-merge and orphan support, snapshot-tested via Vitest fixtures, persisted to `CommitLayout`
- [ ] **Phase 19: Per-Repo Graph UI** - Pixi.js canvas renderer with pan/zoom, viewport virtualization, theme-aware colors, commit drawer, URL state, and leak-free Fast-Refresh lifecycle

## Phase Details

### Phase 16: Data Layer + Sync Foundation
**Goal**: Users can trigger a repo sync and observe background commit history, branches, tags, and PR associations land in the local database reliably, even across force-pushes and token expiry.
**Description**: Lands the Prisma schema additions (`Commit`, `CommitParent` with explicit `parentIndex`, `Branch`, `Tag`, `PullRequest`, `PullRequestCommit`, `CommitClassification`, `CommitLayout`, `SyncState`, `SyncJob` plus two `UserSettings` fields), applies WAL/synchronous/busy_timeout pragmas on every Prisma connection, and splits GitHub I/O per SUMMARY.md's authoritative REST-first / GraphQL-for-enrichment decision — REST for bulk commits/branches/tags, GraphQL only for per-commit `associatedPullRequests(first:1)`. Implements the `cachedGitHubGraphQL` sibling helper (query-body-hash keyed, explicitly not layered onto `cachedGitHubFetch`), force-push reconciliation by walking from `SyncState.lastSyncedTipSha` and marking unreachable commits, single-flight per-repo locking via `BEGIN IMMEDIATE`, `p-queue` cap of 4 concurrent GitHub calls, rate-limit backoff on 429/`X-RateLimit-Remaining=0`, 401 token refresh, `queueMicrotask` in-process orchestrator (no Redis/BullMQ), and startup recovery marking orphaned `running` jobs `failed`.
**Depends on**: Nothing (first phase of v1.2; v1.1 Phase 15 is paused, not blocking)
**Parallelization**: Phase 18 (Layout Engine) can start in parallel as soon as A1 (schema + DTO types + GraphQL client module) lands — it is fixture-driven and does not require the full sync worker. Phase 17 (Classifier) can start once A1 exists via a seed script.
**Requirements**: DATA-01, DATA-02, DATA-03, DATA-04, SYNC-01, SYNC-02, SYNC-03, SYNC-04, SYNC-05, SYNC-06, SYNC-07, SYNC-08, SYNC-09, SYNC-10, SYNC-11, SYNC-12
**Success Criteria** (what must be TRUE):
  1. A user can `POST /api/sync/repo/[owner]/[name]` and receive a 202 with a job ID, then poll `GET /api/sync/repo/[owner]/[name]/status` and watch `{status, progress, total, lastError}` advance from `queued` → `running` → `completed` as commits, branches, tags, and PR associations populate the database.
  2. Running a sync a second time when GitHub's `pushed_at` has not advanced returns `completed` immediately without fetching any pages, and running it after a force-push marks unreachable commits `unreachable=true` without deleting history.
  3. Starting two syncs against the same repo simultaneously results in exactly one worker running (single-flight lock holds), and killing the Next.js process mid-sync then restarting marks the orphaned `running` job `failed` on boot.
  4. During heavy sync, a `.db-shm` file is present (WAL active), GitHub 429 responses cause the worker to pause until `X-RateLimit-Reset`, and a 401 mid-sync silently refreshes the token and resumes without surfacing an error to the user.
  5. The Settings page reads and writes `enableAiExplanations` (default `false`) and `graphStalenessMs` (default `300000`) to the `UserSettings` row.
**Plans**: 4 plans in 3 waves
- [ ] 16-01-PLAN.md — A1 foundation: Prisma schema + WAL pragmas + DTOs + cachedGitHubGraphQL sibling (wave 1; unblocks Phases 17 and 18)
- [ ] 16-02-PLAN.md — REST sync core: probe, commit/branch/tag fetchers, batched persist, force-push reachability BFS, single-flight lock (wave 2)
- [ ] 16-03-PLAN.md — Cross-cutting: shared p-queue (concurrency 4), 429 backoff, 401 token refresh, GraphQL PR enrichment (wave 2, parallel with 16-02)
- [ ] 16-04-PLAN.md — Orchestrator + API routes (POST 202, GET status) + instrumentation.ts startup recovery (wave 3)

### Phase 17: AI Commit Classifier
**Goal**: Every synced commit receives a deterministic type label (and optional domain tags and one-line explanation) from the existing Python Scout agent, cached forever and safe from cost runaway.
**Description**: Adds a `POST /api/classify-commits` endpoint to `python-agent/main.py` with a `temperature=0`, pinned-model LLM call over 11 types (`feat, fix, refactor, perf, docs, test, build, ci, chore, security, revert`) and 5 domains (`auth, db, ui, api, infra` — note: `build` is a type, `infra` is the domain, avoiding collision per SUMMARY.md). Next.js `src/lib/graph/classifier.ts` filters pending rows (`classification IS NULL`), batches 20 commits per call, caps at 4 concurrent batches via `p-queue`, caches per-SHA + `classifyingVersion` forever, and logs token usage to the existing `AIUsage` table. Revert commits (`Revert ` prefix) and merge commits bypass the LLM with deterministic labels. A watchdog resets rows stuck in `classifying` status for more than 5 minutes. `SETTING-01` surfaces the `enableAiExplanations` toggle (default OFF) — when OFF, the classifier sets `explanation=null` and consumes zero explanation-cost tokens.
**Depends on**: Phase 16 (requires the `CommitClassification` schema, `AIUsage` logging surface, and the GitHub token lifecycle from sync); can start once Phase 16 A1 (schema + DTOs) exists using a seed script.
**Parallelization**: Can run concurrently with Phase 18 (Layout Engine) and the first steps of Phase 19 (Pixi shell + fixtures) — classification badges can be stubbed with a neutral fallback in the UI and filled in as classifier output arrives.
**Requirements**: CLASS-01, CLASS-02, CLASS-03, CLASS-04, CLASS-05, CLASS-06, CLASS-07, CLASS-08, CLASS-09, CLASS-10, CLASS-11, SETTING-01
**Success Criteria** (what must be TRUE):
  1. After a repo sync completes, every `Commit` row has a non-null `CommitClassification` with one of the 11 types and zero or more of the 5 domains, and merge commits plus any commit whose message starts with `Revert ` are labeled deterministically without hitting the LLM.
  2. Re-running classification on the same commits produces zero new LLM calls (cache hit on SHA + `classifyingVersion`) and zero new `AIUsage` rows, while bumping `classifyingVersion` triggers a full re-classify with fresh token-usage rows logged.
  3. With `enableAiExplanations` OFF in Settings, no commit has an `explanation` string and the classifier's logged token counts stay at the labels-only baseline; toggling it ON causes subsequent batches to produce one-line explanations without re-classifying already-labeled commits.
  4. Killing the Python agent mid-batch leaves at most one batch of rows in `classifying` status; within 5 minutes the watchdog returns those rows to unclassified and the next classifier run picks them up.
  5. Two commits in the same batch with identical messages and diffs produce byte-identical `{type, domains[]}` output across runs (temperature=0 + pinned model verified).
**Plans**: 3 plans in 2 waves
- [ ] 17-01-PLAN.md — Schema migration (CommitClassification.status, UserSettings.aiDailyCapCents, AIUsage createdAt index) + Python /api/classify-commits endpoint + Pydantic models + usage-tracker pricing entry (wave 1; unblocks 17-02 and 17-03)
- [ ] 17-02-PLAN.md — Next.js classifier orchestrator: batching, shared p-queue, deterministic merge/revert bypass, diff-summary fetch, watchdog, hard-cap enforcement, AIUsage logging, runSync auto-trigger, instrumentation boot sweep (wave 2)
- [ ] 17-03-PLAN.md — Settings 'AI Features' card + always-visible side-nav spend indicator + manual /api/classify/repo/[owner]/[name] endpoint + /api/ai/spend feed (wave 2, parallel with 17-02)

### Phase 18: Pure-TS Layout Engine
**Goal**: Given the commits, parents, and refs for any repo — including octopus merges and orphan branches — the engine returns deterministic, first-parent-preserving lane positions that survive resync without visual reshuffle.
**Description**: Implements a hand-rolled pvigier-style lane-packer in `src/lib/graph/layout/` with **zero Pixi/React imports** (pure TS, framework-free). Topologically sorts commits with `(committerDate DESC, sha ASC)` tiebreakers so output is byte-identical across runs (locked in by Vitest snapshot tests). A commit's first parent (`parentIndex=0` from the `CommitParent` join table) shares the child's lane whenever possible to preserve the trunk visually; closed lanes are reused to minimize graph width. Octopus merges (`parents.length > 2`) reserve `max(N, 2)` lane-width and render without crashing; orphan branches (no common ancestor) render as separate weakly-connected bands. Results persist to `CommitLayout` (keyed by SHA) so resync preserves existing positions where possible per SUMMARY.md pitfall #4. Vitest fixture suite covers linear history, single-merge, octopus (3+ parents), orphan, and force-pushed range scenarios.
**Depends on**: Phase 16 A1 (needs the `Commit` / `CommitParent` / `CommitLayout` DTO types and schema shape) — **can start in parallel with the rest of Phase 16 and all of Phase 17** once A1 lands. No runtime DB access needed; drives entirely off fixtures.
**Parallelization**: The biggest schedule lever per SUMMARY.md — "A1 + Phase 18 on Day 0." Phase 19 D1 (Pixi shell with fixtures) can start as soon as this phase publishes its output types.
**Requirements**: LAYOUT-01, LAYOUT-02, LAYOUT-03, LAYOUT-04, LAYOUT-05, LAYOUT-06, LAYOUT-07, LAYOUT-08, LAYOUT-09
**Success Criteria** (what must be TRUE):
  1. Passing the same `{commits, parents, refs}` input to the layout engine twice produces byte-identical `{positions, edges, laneCount}` output, and a Vitest snapshot test proves it across every fixture scenario.
  2. A linear main-line repo renders as a single lane with the first-parent chain preserved; branches merge into it and close their lane for reuse, yielding a minimal-width graph rather than ever-widening columns.
  3. The 3-parent octopus-merge fixture produces a layout with three incoming edges routed into the merge commit without crashing or dropping edges, and the orphan-branch fixture produces two visually separated weakly-connected bands.
  4. Layout output for any repo imports zero Pixi or React modules (verified by a lint rule or test asserting on import graph) — the engine runs in Node, in the browser, and in test workers identically.
  5. After a resync that adds new commits to the tip, previously laid-out commits retain their `x / y / laneIdx` values from `CommitLayout`; only new and unreachable-reconciled commits recompute.
**Plans**: TBD

### Phase 19: Per-Repo Graph UI
**Goal**: A user can open `/repo/[owner]/[name]/graph`, pan and zoom through thousands of commits smoothly in any of the 6 synthwave themes, click any commit to inspect it in a slide-in drawer with AI badges, and share the view via URL — all without leaking WebGL contexts across Fast Refresh.
**Description**: Integration phase. Adds the `/repo/[owner]/[name]/graph` tab to the existing viewer layout, wires an RSC `page.tsx` that hands Prisma data to a `'use client'` `<CommitGraphPanel>` via `dynamic({ssr: false})` and react-query `initialData` (zero first-paint fetch). First visit triggers a background sync if data is missing or stale vs `graphStalenessMs`, showing a progress skeleton with live commit count. Renders with Pixi.js v8 + `@pixi/react` + `pixi-viewport` — lane-colored dots, curved merge strokes, floating branch chips in lane color (default branch pinned leftmost), visually distinct tag chips, deduped author avatars with initials fallback at `?s=32`, and the AI classification type badge inline on each commit row. Viewport virtualization caps active Pixi objects at ~500 regardless of total commit count; the graph handles 2,000 commits smoothly and stays usable (if degraded) at 10,000. Critically applies the Pixi leak-free pattern from SUMMARY.md pitfall #5: `AbortController`-guarded init + full-option `destroy(true, {children: true, texture: true, textureSource: true})` on unmount. Commit drawer reuses v1.1's slide-in pattern (no new drawer infra) and shows full message, author/committer, parents, files, stats, type badge, domain badges, copy-SHA button, Esc-to-close, optional AI explanation when `enableAiExplanations` is ON, and hover tooltips on commit dots and ref chips; file entries link out to the v1.1 file viewer (no diff viewer rebuild). URL carries `?c={sha}` both directions. `SETTING-02` exposes `graphStalenessMs` (default 5 min). All 6 synthwave themes drive Pixi colors from theme tokens and switching themes updates the canvas without a remount leak.
**Depends on**: Phase 16 (data), Phase 18 (layout) — hard dependencies. Phase 17 (classifier) is beneficial but **not blocking** — classification badges can be stubbed with a neutral fallback and populate as classifier output arrives.
**Parallelization**: D1 (Pixi shell + fixtures) can start the moment Phase 18 publishes layout output types; D2 (viewport/virtualization/drawer) once Phase 16's sync worker is producing data; D3 is the serial integration close-out.
**Requirements**: GRAPH-01, GRAPH-02, GRAPH-03, GRAPH-04, GRAPH-05, GRAPH-06, GRAPH-07, GRAPH-08, GRAPH-09, GRAPH-10, GRAPH-11, GRAPH-12, GRAPH-13, GRAPH-14, GRAPH-15, DRAWER-01, DRAWER-02, DRAWER-03, DRAWER-04, DRAWER-05, DRAWER-06, DRAWER-07, DRAWER-08, DRAWER-09, SETTING-02
**Success Criteria** (what must be TRUE):
  1. Navigating to `/repo/[owner]/[name]/graph` on a fresh repo shows a progress skeleton with a growing commit count, then renders a Pixi canvas with lane-colored dots, curved merge strokes, branch chips (default branch pinned leftmost), tag chips (visually distinct), author avatars (deduped, initials fallback), and a classification type badge on each commit; the user can pan by drag and zoom by wheel/pinch smoothly at 2,000 commits.
  2. Clicking any commit opens a slide-in drawer showing the full message, author, committer, parent SHAs, changed file list with additions/deletions/files-changed stats, the type badge, all domain badges, and a copy-SHA button that copies the full 40-char SHA; pressing Esc closes the drawer, and hovering a commit dot or branch/tag chip shows a tooltip.
  3. Opening a commit's drawer writes `?c={sha}` to the URL, and pasting a URL with `?c={sha}` into a new tab lands on the graph with that commit's drawer already open.
  4. Switching between all 6 synthwave themes recolors the canvas (dots, strokes, chips) without remount flicker and without accumulating WebGL contexts across Next.js Fast Refresh (verified with DevTools — no `CONTEXT_LOST_WEBGL` warnings after 20+ HMR cycles); rate-limit, network-error, and empty-repo states each show clear, themed messaging.
  5. With `enableAiExplanations` ON and a cached explanation present, the drawer displays it; with the setting OFF, the drawer shows no explanation block. The Settings page lets the user change `graphStalenessMs`, and subsequent tab opens respect the new staleness threshold when deciding whether to background-sync.
**Plans**: TBD

## Progress

**Execution Order:** 7 → 8 → 9 → 10 → 11 → 12 → 13 → 14 → 15 → 16 → 17 → 18 → 19

(Phases 18 and 17 can execute in parallel with Phase 16 after A1 lands; Phase 19 is serial integration last.)

| Phase | Milestone | Plans Complete | Status | Completed |
|-------|-----------|----------------|--------|-----------|
| 1. Cleanup and Quick Wins | v1.0 | 3/3 | Complete | 2026-03-16 |
| 2. Trending Inline Actions | v1.0 | 3/3 | Complete | 2026-03-16 |
| 3. Embedded GitHub Views | v1.0 | 3/3 | Complete | 2026-03-16 |
| 4. Polish and Viewer Completion | v1.0 | 3/3 | Complete | 2026-03-16 |
| 5. Update Trending Repos and AI Scout | v1.0 | 4/4 | Complete | 2026-03-16 |
| 6. Repo Shopping Cart | v1.0 | 6/6 | Complete | 2026-03-17 |
| 7. Infrastructure Fixes | v1.1 | 2/2 | Complete | 2026-03-22 |
| 8. In-Pane File Viewer | v1.1 | 3/3 | Complete | 2026-03-22 |
| 9. Viewer Consistency and Card Styling | v1.1 | 2/2 | Complete | 2026-03-23 |
| 10. TheGridCN UI Refactor and Theming | v1.1 | 6/6 | Complete | 2026-03-24 |
| 11. Sorting and Auto GitHub Sync | v1.1 | 4/4 | Complete | 2026-03-24 |
| 12. Configurable Glow Intensity | v1.1 | 2/2 | Complete | 2026-03-24 |
| 13. Robust Documentation | v1.1 | 3/3 | Complete | 2026-03-25 |
| 14. Login Screen Refactor | v1.1 | 3/3 | Complete | 2026-03-25 |
| 15. GitHub Viewer Tabs, User Vault, AI & Security | v1.1 | 9/10 | Paused | - |
| 16. Data Layer + Sync Foundation | 4/4 | Complete    | 2026-04-21 | - |
| 17. AI Commit Classifier | 4/4 | Complete    | 2026-04-22 | - |
| 18. Pure-TS Layout Engine | v1.2 | 0/TBD | Not started | - |
| 19. Per-Repo Graph UI | v1.2 | 0/TBD | Not started | - |
