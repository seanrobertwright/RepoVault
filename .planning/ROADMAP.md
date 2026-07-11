# Roadmap: RepoVault

## Milestones

- v1.0 Polishing -- Phases 1-6 (shipped 2026-03-22)
- v1.1 UI Consistency -- Phases 7-15 (shipped 2026-07-07)
- v1.2 GitGowen -- Phases 16-19 (foundation shipped; Phases 18-19 re-sequenced into v1.3 as 23-24)
- v1.3 GitGowen Harden & Remote -- Phases 20-24 (in progress, started 2026-07-07)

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
<summary>v1.1 UI Consistency (Phases 7-15) -- SHIPPED 2026-07-07</summary>

- [x] Phase 7: Infrastructure Fixes (2/2 plans) -- completed 2026-03-22
- [x] Phase 8: In-Pane File Viewer (3/3 plans) -- completed 2026-03-22
- [x] Phase 9: Viewer Consistency and Card Styling (2/2 plans) -- completed 2026-03-23
- [x] Phase 10: TheGridCN UI Refactor and Theming (6/6 plans) -- completed 2026-03-24
- [x] Phase 11: Sorting and Auto GitHub Sync (4/4 plans) -- completed 2026-03-24
- [x] Phase 12: Configurable Glow Intensity (2/2 plans) -- completed 2026-03-24
- [x] Phase 13: Robust Documentation (3/3 plans) -- completed 2026-03-25
- [x] Phase 14: Login Screen Refactor (3/3 plans) -- completed 2026-03-25
- [x] Phase 15: GitHub Viewer Tabs, User Vault, AI & Security (10/10 plans) -- completed 2026-07-07

Phase 15 closed: the 10th plan (15-10) was a verification gate, satisfied by automated checks (build + typecheck + 254/254 tests green) plus the fact that Phases 16-17 built successfully on its output.

</details>

### v1.2 GitGowen (In Progress)

**Milestone Goal:** Ship GitGowen v0.1 — a gorgeous, read-only per-repo commit graph at `/repo/[owner]/[name]/graph` powered by a REST-first/GraphQL-for-enrichment sync pipeline into SQLite, AI commit classification via the existing Python Scout agent, a deterministic pure-TS layout engine, and a Pixi.js v8 WebGL renderer with pan/zoom that scales smoothly to 2,000+ commits across all 6 synthwave themes.

- [x] **Phase 16: Data Layer + Sync Foundation** - New Prisma models, WAL pragmas, REST-first bulk commit sync + GraphQL PR enrichment, force-push reconciliation, token refresh, and single-flight sync orchestration
 (completed 2026-04-21)

- [x] **Phase 17: AI Commit Classifier** - Python `/api/classify-commits` endpoint, deterministic batched classification (types + domains), watchdog, cost controls, and opt-in explanations setting
 (completed 2026-04-21)

- [→] **Phase 18: Pure-TS Layout Engine** - Re-sequenced into v1.3 as Phase 23 (build after hardening, per "harden foundation first")
- [→] **Phase 19: Per-Repo Graph UI** - Re-sequenced into v1.3 as Phase 24

### v1.3 GitGowen — Harden & Remote (In Progress, started 2026-07-07)

**Milestone Goal:** Make RepoVault safe to run beyond localhost as a single-user app, fix the v1.2 sync/classifier foundation bugs, realign AI providers for remote/BYO-key use, and finish GitGowen v0.1 on the hardened base. Full detail: `.planning/milestones/v1.3-REQUIREMENTS.md`, `v1.3-ROADMAP.md`.

- [x] **Quick wins** (2026-07-03) — greened tests (254/254), fixed RCE (clone.ts) + XSS (log-viewer) + sign-in allowlist, git hygiene
- [x] **Phase 20: Front-Door Security** - agent auth + loopback, remove/gate ttyd, CSP headers, token off session, orphan collections routes, GITHUB_ID mismatch, token rotation (HARD-04…12)
 (completed 2026-07-07)

- [x] **Phase 21: Foundation Correctness + Cost Safety** - cache pagination, REST token refresh, GraphQL p-queue, 429 handling, classifier double-spend fixes, indexes (FOUND-01…06, COST-01…05) (completed 2026-07-08)
- [x] **Phase 22: AI Provider Realignment** - OpenRouter + Local AI first-class, codex/ToS honesty, GitHub Models relabel (PROV-01…05) (completed 2026-07-08)
- [x] **Phase 23: GitGowen Layout Engine** - the former v1.2 Phase 18 (LAYOUT-01…09) — 5/5 plans (incl. 23-05 gap closure: frozen-aware lane packing); re-verification passed 9/9 (completed 2026-07-09)
- [ ] **Phase 24: GitGowen Graph UI** - the former v1.2 Phase 19 (GRAPH/DRAWER/SETTING-02) + deferred real-repo UAT from Phases 16-17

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

- [x] 16-01-PLAN.md — A1 foundation: Prisma schema + WAL pragmas + DTOs + cachedGitHubGraphQL sibling (wave 1; unblocks Phases 17 and 18)
- [x] 16-02-PLAN.md — REST sync core: probe, commit/branch/tag fetchers, batched persist, force-push reachability BFS, single-flight lock (wave 2)
- [x] 16-03-PLAN.md — Cross-cutting: shared p-queue (concurrency 4), 429 backoff, 401 token refresh, GraphQL PR enrichment (wave 2, parallel with 16-02)
- [x] 16-04-PLAN.md — Orchestrator + API routes (POST 202, GET status) + instrumentation.ts startup recovery (wave 3)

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

**Plans**: 4 plans in 2 waves

- [x] 17-01-PLAN.md — Schema migration (CommitClassification.status, UserSettings.aiDailyCapCents, AIUsage createdAt index) + Python /api/classify-commits endpoint + Pydantic models + usage-tracker pricing entry (wave 1; unblocks 17-02 and 17-03)
- [x] 17-02-PLAN.md — Next.js classifier orchestrator: batching, shared p-queue, deterministic merge/revert bypass, diff-summary fetch, watchdog, hard-cap enforcement, AIUsage logging, runSync auto-trigger, instrumentation boot sweep (wave 2)
- [x] 17-03-PLAN.md — Settings 'AI Features' card + always-visible side-nav spend indicator + manual /api/classify/repo/[owner]/[name] endpoint + /api/ai/spend feed (wave 2, parallel with 17-02)
- [x] 17-04-PLAN.md — Gap closure: deterministic Claude CLI invocation for CLASS-04 (temperature-zero argv or prompt-level determinism preamble, regression-locked) (wave 1)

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

**Plans**: 4 plans in 4 waves (2/4 complete)

- [x] 23-01-PLAN.md — Wave 1 foundation: layout DTOs (LayoutCommit/LayoutInput/Position/Edge/LayoutResult + LayoutCycleError), LAYOUT_VERSION/LAYOUT_SPACING leaves, zero-Pixi/React ESLint guard + no-framework test, five LAYOUT-09 fixtures (LAYOUT-01)
- [x] 23-02-PLAN.md — Wave 2: deterministic iterative Kahn topo-sort with (committerDate DESC, sha ASC) tiebreak, boundary-skip + cycle guard + 2000-chain iterative safety (LAYOUT-03)
- [x] 23-03-PLAN.md — Wave 3: pvigier active-lanes packer engine + public barrel + committed 5-fixture snapshot suite; first-parent trunk, lane reuse, octopus, WCC bands, unreachable pass-through, frozen lock-and-append seam (LAYOUT-01/02/04/05/06/07/09)
- [x] 23-04-PLAN.md — Wave 4: CommitLayout persistence adapter (persist.ts, only Prisma-touching layout file) — repo-scoped reads, fresh-reachable freeze + stale/unreachable recompute, raw ON CONFLICT upsert stamping LAYOUT_VERSION, real-DB lock-and-append test (LAYOUT-08)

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

### Phase 20: Front-Door Security

**Goal**: RepoVault can be exposed on a tailnet/VPS as a single-user app without an unauthenticated attack surface — only the allowlisted user can authenticate, the Python agent and any dev shell are not reachable from the network, every API route enforces auth, and the browser session no longer carries a write-scoped GitHub token.
**Description**: Completes the perimeter hardening begun in the v1.3 quick-wins pass (HARD-01 sign-in allowlist, HARD-02 log-viewer XSS, HARD-03 clone RCE — already done). Fixes the `GITHUB_ID`/`GITHUB_CLIENT_ID` env-name mismatch that breaks SYNC-09 token refresh; adds `requireAuth()` to the two orphan `collections` routes; binds the Python agent to loopback and requires a shared-secret header on every route (gating/removing the credentials-write endpoint); removes or password-protects `ttyd` and stops publishing the `1024-1999` port range in Docker; removes the write-scoped GitHub access token from the client-visible session object; adds security headers (CSP `frame-ancestors 'none'`, `X-Content-Type-Options`, `Referrer-Policy`) in `next.config.ts`; encodes the `path` param in the repo contents route and caps the fan-out repo lists; rotates the GitHub OAuth token (sidecars were tracked in a repo with a remote) and tightens `.dockerignore`; and adds a reverse-proxy/HTTPS deployment doc. Single-user-but-internet-reachable threat model per memory `scope-single-user-remote`.
**Depends on**: v1.3 quick wins (HARD-01/02/03, done). Blocks any remote exposure of the app.
**Requirements**: HARD-04, HARD-05, HARD-06, HARD-07, HARD-08, HARD-09, HARD-10, HARD-11, HARD-12
**Success Criteria** (what must be TRUE):

  1. A GitHub account not in `AUTH_ALLOWED_GITHUB_LOGINS` is rejected at sign-in (the `signIn` callback returns false and logs a denial), and with the allowlist set, only the owner's identity can create a session.
  2. `src/lib/graph/sync/token.ts` reads the same GitHub OAuth env names as the rest of the app (`GITHUB_ID`/`GITHUB_SECRET`), so a 401 during REST sync triggers a real token refresh instead of throwing "not configured".
  3. `GET/PATCH/DELETE /api/collections/[id]` and `POST/DELETE /api/collections/[id]/repos` return 401 without a valid session (the `// TODO: auth` comments are gone and `requireAuth()` is called), and no route in `src/app/api/**` (excluding the NextAuth handler) lacks an auth check.
  4. The Python agent process binds `127.0.0.1` (not `0.0.0.0`), rejects requests without the shared-secret header, and the credentials-write endpoint is gated or removed; the Next.js callers send the secret.
  5. The production Docker image/compose does not expose an unauthenticated root shell (ttyd removed or password-protected + loopback) and does not publish the `1024-1999` range; the GitHub access token no longer appears in the `/api/auth/session` response; `next.config.ts` sets CSP/`X-Content-Type-Options`/`Referrer-Policy`; the repo contents route rejects `..` path segments; the GitHub OAuth token has been rotated and `.dockerignore` excludes `*.db*`.

**Plans**: 4/4 plans complete (3 in wave 1, 1 in wave 2)

- [x] 20-01-PLAN.md — Quick perimeter fixes: OAuth env-name (HARD-04), collections auth (HARD-05), path/fan-out hardening (HARD-11), .dockerignore (HARD-10)
- [x] 20-02-PLAN.md — Python agent shared-secret + gate credentials, remove ttyd/wide ports, agent internal-only (HARD-06, HARD-07)
- [x] 20-03-PLAN.md — Security headers in next.config.ts, OAuth rotation runbook, reverse-proxy/HTTPS deployment doc (HARD-09, HARD-10, HARD-12)
- [x] 20-04-PLAN.md — Remove GitHub access token from the client-visible session; server-side lookup only (HARD-08)

### Phase 21: Foundation Correctness + Cost Safety

**Goal**: The v1.2 sync/classifier foundation behaves correctly under the failure modes it claims to handle — no silently truncated commit graphs, REST token refresh works, all GitHub traffic respects the shared rate-limit queue, and the classifier cannot double-spend or discard paid results — so Phases 23–24 build on a sound base.
**Description**: Fixes the correctness bugs found in the 2026-07-03 review (`.agents/code-reviews/2026-07-03-comprehensive-review.md`). Persists/rehydrates `hasMore`/`link`/rate-limit fields in the SQLite `GithubCache` tier (fixes silent commit-graph truncation after a process restart); throws `GitHubUnauthorizedError` on REST 401 so token refresh works for REST, not just GraphQL; routes GraphQL PR enrichment through the shared `queueGraphQL` with `handleGraphQLRateLimit`; adds reactive 429/secondary-limit handling in `queueFetch`; replaces the rate-limit silent `return []` fallback with a typed result the UI can surface; adds missing indexes. Cost-safety: single-flight guard on `runClassifier`; watchdog that cannot delete rows a paused-but-live batch is still processing; writes `classifyingVersion` in both paths; moves the diff-summary `Promise.all` inside the try with per-commit fallback; labels merges oldest-first; adds an `AbortSignal` timeout on the Python-agent fetch; reconciles response SHAs against request SHAs and caps batch size on the Python side.
**Depends on**: Phase 20 (not strictly, but sequenced after). Can overlap Phase 22.
**Requirements**: FOUND-01, FOUND-02, FOUND-03, FOUND-04, FOUND-05, FOUND-06, FOUND-07, COST-01, COST-02, COST-03, COST-04, COST-05
**Success Criteria** (what must be TRUE):

  1. A sync started within the staleness window after a process restart fetches all pages (the SQLite cache tier returns real `hasMore`/`link`), never "completing" with a truncated commit set.
  2. A 401 from a REST sync call triggers a token refresh and the sync resumes; a 429/secondary limit pauses the queue until reset and re-enqueues rather than failing the sync.
  3. Running sync auto-trigger and a manual classify concurrently on the same repo results in each pending commit being submitted to the LLM at most once (no ~2× spend, no double `AIUsage` rows), and a batch paused by rate-limiting is not deleted by the watchdog.
  4. Bumping `CLASSIFYING_VERSION` re-classifies history once and then converges (reverts/merges are not re-pended every run).
  5. The Python `/api/classify-commits` endpoint rejects a response whose SHAs don't match the request, and rejects an over-large batch.
  6. Syncing a fork whose history overlaps an already-synced upstream retains both repos' commits (composite `(repoId, sha)` PK) — neither graph is silently truncated by `INSERT OR IGNORE`, and classification/layout/reachability stay correctly scoped per repo.

**Plans**: 6/6 plans complete

- [x] 21-01-PLAN.md — Sync REST reliability + additive schema: SQLite cache pagination/rate-limit persist (FOUND-01), REST 401 refresh (FOUND-02), reactive 429 + informational lastError + pauseUntil max-reset (FOUND-04), missing indexes (FOUND-06) (wave 1)
- [x] 21-02-PLAN.md — Rate-limit UX: typed search/trending result + shared RateLimitNotice with live countdown, per 21-UI-SPEC (FOUND-05) (wave 1)
- [x] 21-03-PLAN.md — Boundary hardening: GraphQL PR enrichment via shared queueGraphQL (FOUND-03), Python agent SHA reconciliation + input caps (COST-05) (wave 1)
- [x] 21-04-PLAN.md — Classifier single-flight (dedicated ClassifierLock table, COST-01) + watchdog cutoff raise + missing-SHA re-pend (COST-02) (wave 2, depends 21-01)
- [x] 21-05-PLAN.md — Classifier determinism (classifyingVersion in deterministic path, COST-03) + diff resilience/oldest-first merges/fetch timeout (COST-04) (wave 3, depends 21-04)
- [x] 21-06-PLAN.md — Composite (repoId, sha) PK: schema rewrite + table-rebuild migration + repo-scoped lookups + fork-after-upstream fixture (FOUND-07) — dedicated, serialized (wave 4, depends 21-01/03/04/05)

### Phase 22: AI Provider Realignment

**Goal**: A user running RepoVault remotely can configure AI with a ToS-clean, host-independent provider — OpenRouter, a local model, or a BYO API key — as first-class options, and no provider path relies on credential reuse that violates a provider's terms.
**Description**: Surfaces OpenRouter (`https://openrouter.ai/api/v1`) and Local AI/Ollama (`http://localhost:11434/v1`) as first-class provider options built on the existing `openai-compat` adapter (default endpoints + model handling). Makes `codex-cli` honest about the ChatGPT-subscription limitation (the OAuth-token→`api.openai.com/v1` path is ToS-grey and likely 401s) — gate to the real-API-key path or clearly label/degrade; keep CLI providers for local mode, API-key/OpenRouter/local for remote. Removes/isolates the `scripts/*.py` `claude-agent-sdk` usage (an Anthropic ToS violation per the repo's own `Claude Code ToS.md`). Relabels the `github-copilot` provider to "GitHub Models" (its actual target). See memory `ai-provider-tos-strategy`.
**Depends on**: Nothing hard. Can overlap Phase 21.
**Requirements**: PROV-01, PROV-02, PROV-03, PROV-04, PROV-05
**Success Criteria** (what must be TRUE):

  1. Settings offers "OpenRouter" and "Local AI" as named provider options with sensible default endpoints, and selecting them routes chat through the `openai-compat` adapter successfully.
  2. The `codex-cli` provider no longer silently sends a subscription OAuth token to `api.openai.com/v1`; it either uses a real API key or clearly signals the limitation.
  3. The `scripts/*.py` no longer authenticate via `claude-agent-sdk` + `~/.claude/.credentials.json` (removed, isolated, or migrated to `claude -p`).
  4. The provider previously labeled "GitHub Copilot" is labeled "GitHub Models" in the UI.

**Plans**: 6/6 plans complete

Plans:
**Wave 1**

- [x] 22-01-PLAN.md — Provider registry foundation: ProviderDescriptor list + filterProvidersForMode + union extension (D-05)
- [x] 22-02-PLAN.md — codex-cli ToS cleanup: delete OAuth refresh/replay path, real-key only (PROV-03/D-01)
- [x] 22-03-PLAN.md — Relocate `scripts/*.py` claude-agent-sdk KB tooling out of the shipped repo (PROV-04/D-02)

**Wave 2** *(blocked on Wave 1 completion)*

- [x] 22-04-PLAN.md — Registry-driven factory + isConfigured; construct OpenRouter + keyless Local AI (PROV-01/02)
- [x] 22-05-PLAN.md — Relabel status/settings displays via registry → "GitHub Models" (PROV-05/D-00c)
- [x] 22-06-PLAN.md — Server-side DEPLOYMENT_MODE filter + endpoint SSRF guard + settings-page refactor (D-04)

### Phase 23: GitGowen Layout Engine

**Goal**: Given the commits, parents, and refs for any repo — including octopus merges and orphan branches — a pure-TS engine returns deterministic, first-parent-preserving lane positions that survive resync without visual reshuffle. (This is the former v1.2 Phase 18, LAYOUT-01…09, executed on the hardened base.)
**Description**: Implements the hand-rolled pvigier-style lane-packer in `src/lib/graph/layout/` with zero Pixi/React imports, topological sort with `(committerDate DESC, sha ASC)` tiebreakers, first-parent trunk preservation, closed-lane reuse, octopus-merge and orphan-band support, persistence to `CommitLayout`, and a Vitest fixture suite. Full spec in `.planning/ROADMAP.md` former Phase 18 and `.planning/research/SUMMARY.md` pitfall #4.
**Depends on**: Phase 16 A1 (schema/DTOs, done). Sequenced after Phase 21 so it builds on the corrected foundation.
**Requirements**: LAYOUT-01, LAYOUT-02, LAYOUT-03, LAYOUT-04, LAYOUT-05, LAYOUT-06, LAYOUT-07, LAYOUT-08, LAYOUT-09
**Success Criteria** (what must be TRUE):

  1. Identical `{commits, parents, refs}` input produces byte-identical `{positions, edges, laneCount}` output, proven by a Vitest snapshot test across every fixture (linear, single-merge, octopus, orphan, force-pushed).
  2. A linear repo renders as a single first-parent lane; branches merge and close their lane for reuse (minimal width).
  3. The 3-parent octopus fixture lays out with three incoming edges without crashing; the orphan fixture produces separate weakly-connected bands.
  4. The layout module imports zero Pixi/React modules (verified by a lint rule or import-graph test).
  5. After a resync adding tip commits, previously laid-out commits retain their `x/y/laneIdx` from `CommitLayout`; only new/unreachable commits recompute.

**Plans**: 5/5 plans complete

Plans:
**Wave 1**

- [x] 23-01-PLAN.md — Framework-free foundation: DTO types, LAYOUT_SPACING + LAYOUT_VERSION leaves, ESLint zero-Pixi/React guard, 5 fixtures (Wave 1)

**Wave 2** *(blocked on Wave 1 completion)*

- [x] 23-02-PLAN.md — Deterministic Kahn topological sort with (committerDate DESC, sha ASC) tiebreak + cycle guard (Wave 2)

**Wave 3** *(blocked on Wave 2 completion)*

- [x] 23-03-PLAN.md — pvigier active-lanes packer engine + public barrel + snapshot suite across all 5 fixtures (Wave 3)

**Wave 4** *(blocked on Wave 3 completion)*

- [x] 23-04-PLAN.md — CommitLayout persistence adapter with lock-and-append resync + real-DB test (Wave 4) — LAYOUT-08 complete 2026-07-09

**Gap closure** *(post-verification; runs standalone via `/gsd-execute-phase 23 --gaps-only`)*

- [x] 23-05-PLAN.md — Frozen-aware Step C lane packing (pre-reserve frozen lanes + first-parent-frozen continuation) + regression suite reproducing the verifier's collision scenario (LAYOUT-04, LAYOUT-08; closes Truth 5 / CR-01)

### Phase 24: GitGowen Graph UI

**Goal**: A user can open `/repo/[owner]/[name]/graph`, pan/zoom through thousands of commits smoothly in any of the 6 synthwave themes, click a commit to inspect it in a slide-in drawer with AI badges, and share the view by URL — without leaking WebGL contexts across Fast Refresh. (The former v1.2 Phase 19, GRAPH/DRAWER/SETTING-02, plus the deferred real-repo UAT from Phases 16–17.)
**Description**: Integration phase per the former v1.2 Phase 19 spec — RSC `page.tsx` → `'use client'` `<CommitGraphPanel>` via `dynamic({ssr:false})`, Pixi.js v8 + `pixi-viewport`, viewport virtualization (~500 active objects), lane-colored dots, curved merge strokes, branch/tag chips, deduped avatars, inline classification badges, the leak-free Pixi lifecycle, the slide-in commit drawer reusing v1.1's pattern, `?c={sha}` URL state, and the `graphStalenessMs` setting. Closes with the deferred `human_needed` UAT checklists from Phase 16 & 17 verification against a real repo.
**Depends on**: Phase 21 (corrected foundation), Phase 23 (layout). Phase 22 beneficial but not blocking.
**Requirements**: GRAPH-01, GRAPH-02, GRAPH-03, GRAPH-04, GRAPH-05, GRAPH-06, GRAPH-07, GRAPH-08, GRAPH-09, GRAPH-10, GRAPH-11, GRAPH-12, GRAPH-13, GRAPH-14, GRAPH-15, DRAWER-01, DRAWER-02, DRAWER-03, DRAWER-04, DRAWER-05, DRAWER-06, DRAWER-07, DRAWER-08, DRAWER-09, SETTING-02
**Success Criteria** (what must be TRUE):

  1. `/repo/[owner]/[name]/graph` renders a Pixi canvas (lane dots, merge strokes, branch/tag chips, avatars, classification badges) that pans and zooms smoothly at 2,000 commits.
  2. Clicking a commit opens a drawer with full message, author/committer, parents, changed files + stats, type/domain badges, and a copy-SHA button; Esc closes it; hovering a dot or chip shows a tooltip.
  3. Opening a drawer writes `?c={sha}`; loading a `?c={sha}` URL opens that commit's drawer.
  4. Switching all 6 themes recolors the canvas without remount flicker and without accumulating WebGL contexts across 20+ Fast-Refresh cycles; empty/rate-limit/network states show themed messaging.
  5. The deferred Phase 16 & 17 real-repo UAT checklists pass (sync, force-push, kill-mid-sync recovery, cost cap, classifier determinism).

**Plans**: 10/11 plans executed

- [x] 24-01-PLAN.md
- [x] 24-02-PLAN.md
- [x] 24-03-PLAN.md
- [x] 24-04-PLAN.md
- [x] 24-05-PLAN.md
- [x] 24-06-PLAN.md
- [x] 24-07-PLAN.md — Real-repo UAT close-out: automation gate + scaffolding done; genuinely-pending lanes verified (D cost-cap PASS, E security PASS); perf/destructive lanes superseded/deferred to 24-12/24-13 [validation]
- [x] 24-08-PLAN.md — Gap closure (UAT test 2, major): surface the GitGowen Graph from the primary GitHubViewerPane pane via a Graph tab linking to /{owner}/{repo}/graph (GRAPH-01) [wave 1]

**REDESIGN (user-approved, GitKraken-style row-graph — see `24-REDESIGN-OUTLINE.md` + `24-REDESIGN-MOCKUP.html`; chunked, 24-11 authored):**

- [x] 24-11-PLAN.md — Static row-list + SVG graph-gutter renderer from the real DTO, with live theme re-tint (GRAPH-02/03/06/07/08/09/10/11/12) [wave 1]
- [ ] 24-12-PLAN.md *(outline only)* — Interactions + virtualization + docked detail panel (GRAPH-04/05/14/15, DRAWER-01…09) [wave 2]
- [ ] 24-13-PLAN.md *(outline only)* — Pixi retirement & cleanup (retire GRAPH-13 WebGL lifecycle) [wave 3]

## Progress

**Execution Order:** 7…15 (v1.1 ✓) → 16 → 17 (v1.2 foundation ✓) → 20 → 21 → 22 → 23 → 24 (v1.3)

(v1.3: harden first — Phase 20 gates remote exposure; 21 fixes the foundation before 23-24 build the GitGowen UI on it; 22 can overlap 21; 23-24 are the former v1.2 Phases 18-19.)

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
| 15. GitHub Viewer Tabs, User Vault, AI & Security | v1.1 | 10/10 | Complete | 2026-07-07 |
| 16. Data Layer + Sync Foundation | v1.2 | 4/4 | Complete | 2026-04-21 |
| 17. AI Commit Classifier | v1.2 | 4/4 | Complete | 2026-04-22 |
| 20. Front-Door Security | v1.3 | 4/4 | Complete | 2026-07-07 |
| 21. Foundation Correctness + Cost Safety | v1.3 | 6/6 | Complete | 2026-07-08 |
| 22. AI Provider Realignment | v1.3 | 6/6 | Complete | 2026-07-08 |
| 23. GitGowen Layout Engine (was v1.2 P18) | v1.3 | 5/5 | Complete    | 2026-07-09 |
| 24. GitGowen Graph UI (was v1.2 P19) | v1.3 | 10/11 | In Progress|  |
| 25. Repovault Improvements (July design review) | v1.3 | 8/8 | Complete    | 2026-07-10 |

### Phase 25: Repovault Improvements - see "docs/Repository design improvements"

**Goal:** Implement the July 2026 RepoVault Design Review — dial back cyberpunk intensity and restore information hierarchy across Dashboard, Scout, Compare, Collections, and Settings via 7 prioritized presentation-layer refinements (glow defaults, page-title typography, dashboard stat layout, empty states, semantic color, repo-card stabilization, issues-pill treatment), without touching the six-theme system or the Tron identity.
**Requirements**: TBD
**Depends on:** Phase 24
**Plans:** 8/8 plans complete

Plans:

- [x] 24-10-PLAN.md

- [x] 24-09-PLAN.md

**Wave 1**

- [x] 25-01-PLAN.md — Global theme calm-down: Light glow default + heading typography reset (D-01, D-02) [wave 1]
- [x] 25-02-PLAN.md — Dashboard summary strip + neutral counts + filter relocation (D-03, D-05, D-01/D-02 dashboard title) [wave 1]
- [x] 25-06-PLAN.md — Calm remaining page titles: Settings, Scout, Trending, All Repos, Collection/Project detail, Compare wrapper (D-01, D-02) [wave 1]

**Wave 2** *(blocked on Wave 1 completion)*

- [x] 25-03-PLAN.md — Repo card stabilization: equal height + de-glow + neutral colors (D-06, D-01, D-05) [wave 2]
- [x] 25-04-PLAN.md — Purposeful empty states: shared EmptyState + Compare/Collections (D-04, D-01/D-02 titles) [wave 2]

**Wave 3** *(blocked on Wave 2 completion)*

- [x] 25-05-PLAN.md — Dev-overlay config + rainbow-accent audit (D-07) [wave 3]

**Gap Closure (Wave 1)** *(closes 25-VERIFICATION.md truth #13 + operator-approved D-05 WR-01 findings)*

- [x] 25-07-PLAN.md — Calm Projects page title + de-red false-destructive create buttons/chrome (Projects "New Project"/"Create Project", Collections "New Collection", Scout "New Chat" + chat chrome), preserving genuine destructive affordances (D-01, D-02, D-05) [gap closure]
- [x] 25-08-PLAN.md — Equal-height repo cards: wire `h-full` through the two dashboard grid wrappers (dashboard-client grid item + DraggableRepoCard) so RepoCard's existing h-full/mt-auto footer equalizes heights; closes 25-UAT Test 6 (D-06) [gap closure]
