# Requirements: RepoVault v1.2 GitGowen

**Defined:** 2026-04-18
**Core Value:** Users can find any repo they've saved instantly, organized by purpose and tech, with context they added themselves
**Milestone goal:** Ship GitGowen — a gorgeous, read-only per-repo commit graph powered by GitHub API + AI classification, laying the foundation for the multi-repo graph in later minor milestones.

## v1.2 Requirements

Requirements for the v0.1 slice of GitGowen. Each maps to a roadmap phase.

### Data Layer (Phase A)

- [x] **DATA-01**: User's database includes new Prisma models: `Commit`, `CommitParent` (join w/ `parentIndex`), `Branch`, `Tag`, `PullRequest`, `PullRequestCommit`, `CommitClassification`, `CommitLayout`, `SyncState`, `SyncJob`
- [x] **DATA-02**: User's `UserSettings` row gains `enableAiExplanations Boolean @default(false)` and `graphStalenessMs Int @default(300000)` fields
- [x] **DATA-03**: SQLite pragmas (`journal_mode=WAL`, `synchronous=NORMAL`, `busy_timeout=5000`) apply on every Prisma connection
- [x] **DATA-04**: `cachedGitHubGraphQL` helper exists as sibling to `cachedGitHubFetch`, keying cache by `hash(query + vars)`

### Commit Sync (Phase A)

- [x] **SYNC-01**: User can trigger a repo sync via `POST /api/sync/repo/[owner]/[name]` and receive a job ID in a 202 response
- [x] **SYNC-02**: Sync worker fetches commit history via REST `/commits?per_page=100` with pagination and persists to `Commit` + `CommitParent` tables in batched transactions of 500
- [x] **SYNC-03**: Sync worker fetches branches and tags via REST and persists to `Branch` + `Tag` tables
- [x] **SYNC-04**: Sync worker enriches each commit with its associated open-or-merged PR via GraphQL (`commit.associatedPullRequests(first:1)`) and persists to `PullRequest` + `PullRequestCommit`
- [x] **SYNC-05**: Incremental sync is skipped when the repo's REST `pushed_at` is not newer than `SyncState.lastIncrementalAt`
- [x] **SYNC-06**: Sync worker walks from `SyncState.lastSyncedTipSha` and marks unreachable commits `unreachable=true` (force-push reconciliation)
- [x] **SYNC-07**: On Next.js startup, `recovery.ts` marks any orphaned `running` `SyncJob` rows as `failed`
- [x] **SYNC-08**: User can poll `GET /api/sync/repo/[owner]/[name]/status` to receive `{status, progress, total, lastError}`
- [x] **SYNC-09**: GitHub token is refreshed automatically on 401 responses during sync
- [x] **SYNC-10**: Sync respects GitHub rate-limit headers — on 429 or `X-RateLimit-Remaining=0`, worker backs off until `X-RateLimit-Reset`
- [x] **SYNC-11**: Concurrent GitHub API calls are capped at 4 via `p-queue`
- [x] **SYNC-12**: Only a single sync job runs per repo at a time (SQLite `BEGIN IMMEDIATE` single-flight lock)

### AI Commit Classifier (Phase B)

- [x] **CLASS-01**: Python AI Scout agent exposes `POST /api/classify-commits` accepting `{commits: [{sha, message, diffSummary}], includeExplanation: boolean}` and returning `{results: [{sha, type, domains[], explanation?}]}`
- [x] **CLASS-02**: Next.js `classifier.ts` batches pending (`CommitClassification IS NULL`) commits in groups of 20 per LLM call
- [x] **CLASS-03**: Classifier concurrency is capped at 4 batches via `p-queue`
- [x] **CLASS-04**: Classifier runs the Python agent at `temperature=0` with a pinned model for deterministic labels
- [x] **CLASS-05**: Classifications cache by SHA + `classifyingVersion` — unchanged commits are never re-classified
- [x] **CLASS-06**: Watchdog resets rows stuck in `classifying` status for more than 5 minutes back to unclassified
- [x] **CLASS-07**: Classifier logs token usage per batch to the existing `AIUsage` table
- [x] **CLASS-08**: Revert commits (message prefix `Revert `) and merge commits bypass the LLM and receive deterministic labels
- [x] **CLASS-09**: When `UserSettings.enableAiExplanations` is ON, the classifier generates a one-line explanation per commit
- [x] **CLASS-10**: When `enableAiExplanations` is OFF, `explanation` is `null` and no explanation-cost tokens are consumed
- [x] **CLASS-11**: Classifier supports 11 types (`feat, fix, refactor, perf, docs, test, build, ci, chore, security, revert`) and 5 domains (`auth, db, ui, api, infra`)

### Layout Engine (Phase C)

- [x] **LAYOUT-01**: Pure-TS layout module in `src/lib/graph/layout/` accepts `{commits, parents, refs}` and returns `{positions, edges, laneCount}` with zero Pixi/React imports
- [x] **LAYOUT-02**: Layout output is byte-identical for identical input (deterministic — verified by Vitest snapshot test)
- [x] **LAYOUT-03**: Commits are topologically ordered with `(committerDate DESC, sha ASC)` tiebreakers
- [x] **LAYOUT-04**: A commit's first parent (`parentIndex=0`) shares the same lane as the child whenever possible (first-parent trunk preservation)
- [x] **LAYOUT-05**: Closed lanes are reused for new branches to minimize graph width
- [x] **LAYOUT-06**: Octopus merges (parents.length > 2) layout correctly without crashing — fixture with a 3-parent merge passes
- [x] **LAYOUT-07**: Orphan branches (no common ancestor) render as separate weakly-connected bands
- [x] **LAYOUT-08**: Layout results persist to `CommitLayout` table, then resync preserves existing positions where possible
- [x] **LAYOUT-09**: Vitest fixtures cover: linear history, single-merge, octopus, orphan, force-pushed range

### Per-Repo Graph UI (Phase D)

- [x] **GRAPH-01**: `/repo/[owner]/[name]/graph` is a navigable tab in the existing viewer layout
- [x] **GRAPH-02**: First visit triggers background sync if data is missing or stale; a progress skeleton displays commit count as it grows
- [x] **GRAPH-03**: Pixi canvas renders lane-colored commit dots with curved merge strokes
- [x] **GRAPH-04**: User can pan (drag) and zoom (wheel/pinch) smoothly via `pixi-viewport`
- [x] **GRAPH-05**: Viewport virtualization keeps at most ~500 Pixi objects active regardless of total commit count
- [x] **GRAPH-06**: Branch chips float near their HEAD commit in lane color
- [x] **GRAPH-07**: Tag chips render visually distinct from branch chips (shape or color family)
- [x] **GRAPH-08**: Default branch pins to the leftmost lane
- [x] **GRAPH-09**: Author avatars render with initials fallback, deduped by login, and load lazily at `?s=32`
- [x] **GRAPH-10**: AI classification type badge displays inline on each commit row
- [x] **GRAPH-11**: Graph renders correctly across all 6 existing RepoVault synthwave themes; switching themes updates canvas colors without remount leak
- [x] **GRAPH-12**: Empty-repo, rate-limit (with retry-at), and network-error states display clear messaging
- [x] **GRAPH-13**: Pixi Application lifecycle is leak-free across Next.js Fast Refresh — AbortController-guarded init and full `destroy(true, {children:true, texture:true, textureSource:true})` on unmount
- [x] **GRAPH-14**: Graph handles at least 2,000 commits smoothly; 10,000 commits is usable (if degraded)
- [x] **GRAPH-15**: Hovering a commit dot shows a floating tooltip with subject + author + relative date *(differentiator)*

### Commit Drawer (Phase D)

- [x] **DRAWER-01**: Clicking a commit opens a slide-in drawer that reuses the existing v1.1 slide-in pattern
- [x] **DRAWER-02**: Drawer shows full commit message, author, committer, parents list, changed-file list, and stats (additions / deletions / files changed)
- [x] **DRAWER-03**: Drawer shows commit type badge and all assigned domain badges
- [x] **DRAWER-04**: Drawer includes a copy-SHA button that copies the full 40-char SHA to the clipboard *(differentiator)*
- [x] **DRAWER-05**: Esc closes the drawer
- [x] **DRAWER-06**: Opening the drawer writes `?c={sha}` to the URL; navigating to a URL with `?c={sha}` opens the matching commit's drawer
- [x] **DRAWER-07**: When `enableAiExplanations` is ON and an explanation exists for the commit, the drawer displays it
- [x] **DRAWER-08**: Hovering a branch or tag chip in the graph shows a tooltip with ref name + tip date *(differentiator)*
- [x] **DRAWER-09**: Drawer file-list entries link out to the existing v1.1 file viewer (no diff viewer rebuild)

### Settings (Phase B + D)

- [x] **SETTING-01**: Settings page exposes an `enableAiExplanations` toggle (default OFF)
- [x] **SETTING-02**: Settings page exposes a `graphStalenessMs` control (default 5 minutes)

## Future Requirements

Deferred to later GitGowen minor milestones (v0.2 / v0.3 / v0.4), tracked but not in current roadmap.

### v0.2 (Filters + PR Overlay + Classification Color)

- **FILT-01**: Filter graph by author, date range, commit type, domain, branch
- **FILT-02**: Full-text commit search (message + SHA prefix)
- **FILT-03**: Pull request overlay on graph (PR-head chips near merge commits)
- **FILT-04**: Classification-as-color for commit dots (toggle: branch color ↔ type color)

### v0.3 (Global Multi-Repo Graph)

- **GLOB-01**: `/graph` top-level route with collection picker
- **GLOB-02**: Swim-lane layout (one lane per repo, shared time x-axis)
- **GLOB-03**: Cross-repo author threading (visual links between same-author commits across lanes)
- **GLOB-04**: Jump between per-repo and multi-repo views preserves selected commit

### v0.4 (Polish)

- **POLISH-01**: Entrance animations for commits and chips
- **POLISH-02**: Keyboard navigation (j/k next/prev commit, / search, g-g first)
- **POLISH-03**: Full URL state persistence (zoom + pan + filters + selected SHA)
- **POLISH-04**: Empty and loading states fully themed

## Out of Scope

Explicitly excluded from v1.2 (and all GitGowen minor milestones unless noted).

| Feature | Reason |
|---------|--------|
| Any write action (rebase, cherry-pick, revert, merge, checkout, push, stage) | PROJECT.md: "Read-only, GitHub API-driven." Hard boundary. |
| Full diff viewer in the commit drawer | Reuse the v1.1 in-app file viewer on file click; don't rebuild diff UX |
| CI / check-status badges on commits | Out of v0.1; may consider in v0.2+ enrichment pass |
| Live webhook updates for new commits | PROJECT.md: no real-time push; polling + staleness policy only |
| Multi-user / team features | PROJECT.md: personal tool, local only |
| Mobile app | PROJECT.md: desktop browser target |
| Deployment infrastructure / hosted job queue | PROJECT.md: local-only deployment |
| d3-dag layout library | Freezes browser at target scale (d3-dag issue #68) |
| BullMQ / Redis / pg-boss / Inngest / Trigger.dev | Local-only constraint forbids external services |
| Hardcoded parent1/parent2 columns on `Commit` | Octopus merges (N>2 parents) would break; `CommitParent` join table required |

## v1.1 Status (paused)

The v1.1 UI Consistency milestone is paused at Phase 15 (9/10 plans complete). Its requirements live in the git history of this file and can be revisited via `/gsd:audit-milestone` or `/gsd:complete-milestone` when ready.

v1.1 pending requirements for later reference:

- VIEW-10, VIEW-11, VIEW-12 (viewer consistency)
- FILE-01 through FILE-05 (in-app file viewer)
- CARD-01 (card styling)

v1.1 validated requirements: INFRA-01, INFRA-02, INFRA-03, INFRA-04.

## Traceability

**Coverage:** 62/62 v1.2 requirements mapped to phases (100%).

### Category → Phase

| Category | Phase | Count |
|---|---|---|
| DATA (01–04) | Phase 16 | 4 |
| SYNC (01–12) | Phase 16 | 12 |
| CLASS (01–11) | Phase 17 | 11 |
| SETTING-01 | Phase 17 | 1 |
| LAYOUT (01–09) | Phase 18 | 9 |
| GRAPH (01–15) | Phase 19 | 15 |
| DRAWER (01–09) | Phase 19 | 9 |
| SETTING-02 | Phase 19 | 1 |

### Requirement → Phase

| Requirement | Phase | Status |
|---|---|---|
| DATA-01 | Phase 16 | Complete |
| DATA-02 | Phase 16 | Complete |
| DATA-03 | Phase 16 | Complete |
| DATA-04 | Phase 16 | Complete |
| SYNC-01 | Phase 16 | Complete |
| SYNC-02 | Phase 16 | Complete |
| SYNC-03 | Phase 16 | Complete |
| SYNC-04 | Phase 16 | Complete |
| SYNC-05 | Phase 16 | Complete |
| SYNC-06 | Phase 16 | Complete |
| SYNC-07 | Phase 16 | Complete |
| SYNC-08 | Phase 16 | Complete |
| SYNC-09 | Phase 16 | Complete |
| SYNC-10 | Phase 16 | Complete |
| SYNC-11 | Phase 16 | Complete |
| SYNC-12 | Phase 16 | Complete |
| CLASS-01 | Phase 17 | Complete |
| CLASS-02 | Phase 17 | Complete |
| CLASS-03 | Phase 17 | Complete |
| CLASS-04 | Phase 17 | Complete |
| CLASS-05 | Phase 17 | Complete |
| CLASS-06 | Phase 17 | Complete |
| CLASS-07 | Phase 17 | Complete |
| CLASS-08 | Phase 17 | Complete |
| CLASS-09 | Phase 17 | Complete |
| CLASS-10 | Phase 17 | Complete |
| CLASS-11 | Phase 17 | Complete |
| SETTING-01 | Phase 17 | Complete |
| LAYOUT-01 | Phase 18 | Complete |
| LAYOUT-02 | Phase 23 | Complete |
| LAYOUT-03 | Phase 23 | Complete |
| LAYOUT-04 | Phase 23 | Complete |
| LAYOUT-05 | Phase 23 | Complete |
| LAYOUT-06 | Phase 23 | Complete |
| LAYOUT-07 | Phase 23 | Complete |
| LAYOUT-08 | Phase 23 | Complete |
| LAYOUT-09 | Phase 18 | Complete |
| GRAPH-01 | Phase 19 | Complete |
| GRAPH-02 | Phase 19 | Complete |
| GRAPH-03 | Phase 19 | Complete |
| GRAPH-04 | Phase 19 | Complete |
| GRAPH-05 | Phase 19 | Complete |
| GRAPH-06 | Phase 19 | Complete |
| GRAPH-07 | Phase 19 | Complete |
| GRAPH-08 | Phase 19 | Complete |
| GRAPH-09 | Phase 19 | Complete |
| GRAPH-10 | Phase 19 | Complete |
| GRAPH-11 | Phase 19 | Complete |
| GRAPH-12 | Phase 19 | Complete |
| GRAPH-13 | Phase 19 | Complete |
| GRAPH-14 | Phase 19 | Complete |
| GRAPH-15 | Phase 19 | Complete |
| DRAWER-01 | Phase 19 | Complete |
| DRAWER-02 | Phase 19 | Complete |
| DRAWER-03 | Phase 19 | Complete |
| DRAWER-04 | Phase 19 | Complete |
| DRAWER-05 | Phase 19 | Complete |
| DRAWER-06 | Phase 19 | Complete |
| DRAWER-07 | Phase 19 | Complete |
| DRAWER-08 | Phase 19 | Complete |
| DRAWER-09 | Phase 19 | Complete |
| SETTING-02 | Phase 19 | Complete |

Orphaned requirements: none.
Duplicated requirements: none.
Future-milestone requirements (FILT-*, GLOB-*, POLISH-*): intentionally unmapped — out of v1.2 scope.

---

*Requirements defined: 2026-04-18*
*Last updated: 2026-04-18 after v1.2 GitGowen roadmap creation (Phases 16-19 mapped, 62/62 coverage)*
