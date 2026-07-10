---
phase: 24-gitgowen-graph-ui
plan: 05
subsystem: ui
tags: [react-query, polling, swr, staleness, toolbar, error-states, idor, abuse-of-functionality]

# Dependency graph
requires:
  - phase: 24-04
    provides: "CommitGraphPanel scene with `showUnreachable` prop (default false) — the D-08 ghosting toggle point this plan drives"
  - phase: 24-02
    provides: "GET /api/settings/sync → graphStalenessMs (default 300000; 0 = Never) consumed by the SWR gate"
  - phase: 24-01
    provides: "CommitGraphPanel (data/owner/repo props) + GraphDataDTO + RSC page/graph-client island"
provides:
  - "use-sync-status.ts: useSyncStatus(owner,name,active) status poller + syncPollInterval(status) decision fn + classifySyncError(lastError)->{kind,retryAt} + POLL_INTERVAL_MS(1500)"
  - "use-graph-sync.ts: useGraphSync({owner,name,hasData,lastSyncedAt}) SWR controller — triggers ONLY the existing POST /api/sync (409=poll), honors Never sentinel, silent auto-append on completion (router.refresh + invalidateQueries)"
  - "GraphToolbar.tsx: controlled presentational toolbar (Refresh disabled/aria-busy+spin, accent aria-pressed rewritten-history toggle, muted Syncing pill)"
  - "graph-states.tsx: GraphProgressSkeleton/GraphEmptyState/GraphRateLimitState/GraphNetworkErrorState with exact UI-SPEC copy"
  - "GraphDataDTO.lastSyncedAt (epoch ms from SyncState) threaded through graph-data for the D-04 staleness gate"
  - "CommitGraphPanel: owns ephemeral showRewritten useState(false)->scene ghosting; surface precedence skeleton->rate-limit->network->empty->canvas; toolbar pinned to card top"
affects: [24-06, 24-07]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Status-poll self-stop: syncPollInterval feeds react-query refetchInterval, returns false the moment status leaves {queued,running}; refetchIntervalInBackground:false stops hidden tabs (T-24-05-04)"
    - "Error-text firewall: classifySyncError returns only {kind,retryAt}, never the raw lastError — server error internals/tokens never reach the DOM (T-24-05-03)"
    - "Trigger-through-the-existing-endpoint: every sync write goes through POST /api/sync/repo/[owner]/[name]; a 409 (already in flight) is treated as success -> just poll, never re-POST (T-24-05-01)"
    - "SWR mount-once decision guarded by a ref: skeleton path fires immediately on !hasData; staleness path waits for the settings query to resolve so the Never(0) sentinel is honored before deciding"
    - "Date.now() read at the decision point (inside the init effect), not during render — keeps staleness deterministic per mount and satisfies react-hooks/purity"
    - "on-complete auto-append mirrors report-status-poller: notified ref guards a single router.refresh()+invalidateQueries when status flips to completed (D-06)"

key-files:
  created:
    - src/components/graph/use-sync-status.ts
    - src/components/graph/use-sync-status.test.ts
    - src/components/graph/use-graph-sync.ts
    - src/components/graph/use-graph-sync.test.tsx
    - src/components/graph/GraphToolbar.tsx
    - src/components/graph/GraphToolbar.test.tsx
    - src/components/graph/graph-states.tsx
    - src/components/graph/graph-states.test.tsx
  modified:
    - src/app/(viewer)/[owner]/[repo]/graph/CommitGraphPanel.tsx
    - src/app/(viewer)/[owner]/[repo]/graph/graph-data.ts
    - src/app/(viewer)/[owner]/[repo]/graph/__tests__/graph-data.test.ts

key-decisions:
  - "Threaded lastSyncedAt (epoch ms from SyncState.lastIncrementalAt ?? lastFullSyncAt) through the GraphDataDTO — the plan assumed the panel already received lastSyncedAt, but 24-01's DTO/panel only carried data/owner/repo. Added a repoId-scoped syncState.findUnique inside the existing ownership gate (no new data path, T-24-03-04). Rule 2."
  - "D-06 silent auto-append uses router.refresh() (Next App Router RSC re-fetch) in addition to queryClient.invalidateQueries(['graph',owner,name]). The graph data is RSC props, not a client react-query, so invalidateQueries alone is a no-op — router.refresh() is the mechanism that actually re-streams the freshly-synced commits without moving existing positions. Rule 1."
  - "CommitGraphPanel now OWNS the ephemeral toggle (local useState(false)) instead of receiving showUnreachable as a prop — a fresh mount resets the lens to hidden (D-08), and the local boolean IS 24-04's scene ghosting prop (aliased as showUnreachable so every scene effect reads it verbatim). Removed the now-unused prop from the panel signature (no caller passed it)."
  - "GraphToolbar's rewritten-history toggle is a shadcn Button with aria-pressed (no Toggle primitive exists in src/components/ui) — pressed state uses bg-accent/text-accent-foreground per UI-SPEC; the Syncing pill uses bg-muted/text-muted-foreground (muted, never accent)."
  - "State-surface bodies are single JS-string children (not JSX text) so they render as one text node — makes the character-for-character copy assertions exact and sidesteps react/no-unescaped-entities on 'Couldn't'."

requirements-completed: [GRAPH-02, GRAPH-12]

# Metrics
duration: ~12min
completed: 2026-07-10
status: complete
---

# Phase 24 Plan 05: Sync / Staleness UX + Graph State Surfaces Summary

**Made the GitGowen graph feel live and honest: a self-stopping 1–2s sync-status poller, a stale-while-revalidate controller that force-refreshes and background-revalidates ONLY through the existing lock-guarded, rate-limited `POST /api/sync/repo/[owner]/[name]` endpoint (409 = already-running → just poll) while honoring the `Never` staleness sentinel and silently auto-appending new commits on completion, a controlled GraphToolbar (Refresh + ephemeral "Show rewritten history" toggle driving 24-04's ghosting + a muted Syncing pill), and progress / empty / rate-limit / network state surfaces with exact 24-UI-SPEC copy — all wired into CommitGraphPanel.**

## Performance
- **Duration:** ~12 min
- **Tasks:** 3 (all autonomous, all `tdd="true"`)
- **Files:** 11 (8 created, 3 modified)

## Accomplishments
- **Task 1 — sync-status poller + error classifier (D-05):** `use-sync-status.ts` exports `POLL_INTERVAL_MS=1500`, a pure `syncPollInterval(status)` (returns `1500` for queued/running, `false` otherwise) that feeds react-query's `refetchInterval` so polling self-stops the instant a sync finishes, `useSyncStatus(owner,name,active)` (queryKey `["sync-status",owner,name]`, `credentials:"include"`, `refetchIntervalInBackground:false`, owner/name-only — never a client repoId, T-24-05-02/04), and `classifySyncError(lastError)` which parses the queue's exact `Rate limited, resuming at {time}` string into `{kind:"rate-limit", retryAt}` and maps network markers / unknown failures to `{kind:"network"}` — never returning the raw error text (T-24-05-03).
- **Task 2 — SWR controller + GraphToolbar (D-04/06/07/08):** `useGraphSync` reads `graphStalenessMs` from `GET /api/settings/sync` (default 300000, honors `0`=Never), polls via Task 1's hook, runs the D-04 mount decision once (guarded ref: `!hasData` → skeleton + trigger; else stale → background trigger leaving the graph rendered), treats a `409` as success (poll, never re-POST — T-24-05-01), and on the polled status flipping to `completed` fires a single `router.refresh()` + `invalidateQueries(["graph",owner,name])` for the D-06 silent auto-append then clears the skeleton. `GraphToolbar` is a controlled presentational bar: Refresh (`RefreshCw`, `animate-spin` + `disabled`/`aria-busy` while syncing — defense-in-depth over the server 409), an `aria-pressed` accent toggle labelled `Show rewritten history`, and a muted `Syncing…` pill shown only while syncing.
- **Task 3 — state surfaces + panel wiring (GRAPH-02/12, D-08):** `graph-states.tsx` renders the four centered surfaces with exact UI-SPEC copy (`Building graph…` / `{n} commits loaded`; `No commits yet` + body; `GitHub rate limit reached. The graph will refresh automatically at {retryAt} local time.`; `Couldn't reach GitHub. Check your connection and press Refresh to try again.`). `CommitGraphPanel` now owns `showRewritten = useState(false)` (aliased as `showUnreachable` → drives 24-04's scene ghosting; resets hidden every visit, D-08), instantiates `useGraphSync({owner, name:repo, hasData, lastSyncedAt})`, pins `GraphToolbar` to the card top, and selects the surface by precedence: skeleton → rate-limit → network → empty → canvas (the canvas stays mounted with the Syncing pill during a background SWR revalidate).

## Task Commits
1. **Task 1: sync-status polling hook + error classifier (D-05)** — `12ee8ca` (feat)
2. **Task 2: SWR staleness controller + GraphToolbar (D-04/06/07/08)** — `cad83f9` (feat)
3. **Task 3: graph-states surfaces + wire panel (GRAPH-02/12, D-08)** — `130399e` (feat)

_All three tasks were TDD (RED failing/behavioral tests → GREEN implementation committed together per task, matching the 24-04 sibling convention). No plan-level TDD gate mode was active (mvp_mode off)._

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing Critical] `lastSyncedAt` threaded through the GraphDataDTO**
- **Found during:** Task 3
- **Issue:** The plan's Task 3 says to instantiate `useGraphSync({ owner, name, hasData, lastSyncedAt })` with inputs "threaded from the props 24-01's panel already receives", but 24-01's `CommitGraphPanel` only receives `data/owner/repo` and the `GraphDataDTO` carried no `lastSyncedAt`. Without it the D-04 staleness gate can never fire (isStale stays false forever).
- **Fix:** Added `lastSyncedAt: number | null` (epoch ms from `SyncState.lastIncrementalAt ?? lastFullSyncAt`) to the DTO, populated by a repoId-scoped `prisma.syncState.findUnique` inside the existing ownership gate (no new data-fetch path, T-24-03-04). `hasData` is derived in the panel from `data.positions.length`.
- **Files modified:** src/app/(viewer)/[owner]/[repo]/graph/graph-data.ts, .../__tests__/graph-data.test.ts (added syncState mock + lastSyncedAt assertion)
- **Commit:** 130399e

**2. [Rule 1 - Bug] D-06 auto-append uses `router.refresh()`, not just `invalidateQueries`**
- **Found during:** Task 2
- **Issue:** The plan specifies `queryClient.invalidateQueries` on "the graph query key" for the silent auto-append. But the graph data is delivered as RSC props (server component → client island), not via a client-side react-query — so `invalidateQueries` alone is a no-op and no new commits would ever appear.
- **Fix:** On the `completed` transition the controller calls `router.refresh()` (Next App Router RSC re-fetch, the real re-stream mechanism) in addition to `invalidateQueries(["graph",owner,name])` (kept as the documented graph query-key contract for any future client-query consumer). Phase 23 lock-and-append guarantees existing positions never move (D-06).
- **Files modified:** src/components/graph/use-graph-sync.ts
- **Commit:** cad83f9

**Total deviations:** 2 (1 missing-critical data path, 1 bug in the specified auto-append mechanism). No architectural changes; zero new npm deps, zero shadcn blocks, schema read-only.

## Verification
- `npx vitest run` on all four new suites (`use-sync-status.test.ts`, `use-graph-sync.test.tsx`, `GraphToolbar.test.tsx`, `graph-states.test.tsx`) — **20/20 green**.
- `npx vitest run src/components/graph "src/app/(viewer)/[owner]/[repo]/graph"` — **76/76 green** (56 prior + 20 new; the jsdom `getContext()` lines are pre-existing Pixi noise, not failures).
- `npx tsc --noEmit` — **clean (exit 0)**: the CommitGraphPanel wiring (useGraphSync return shape, GraphToolbar props, 24-04 `showUnreachable` alias) and the extended DTO type-check against the 24-01/24-04 seams.
- `npx eslint` on all 11 changed files — **exit 0 (no errors)**. Two advisory warnings remain (`react-hooks/set-state-in-effect` on `setShowSkeleton` inside the mount-decision and on-complete effects) — the same status-transition-drives-local-state pattern used by the in-repo `report-status-poller.tsx`; the state is required so the skeleton clears on a zero-commit completion rather than looping on `!hasData`.
- Manual/UAT (deferred to 24-07 per phase plan): first-visit `Building graph…` growing count → canvas; stale visit renders immediately with the `Syncing…` pill; Refresh disables while syncing; the rewritten-history toggle ghosts/unghosts and resets OFF on reload; rate-limit/network copy.

## Deferred Issues
- **Pre-existing `use-pixi-app.ts:34` eslint error** (`react-hooks/refs`, a 24-01 file already logged to `deferred-items.md`) — out of scope; every 24-05 file lints clean (exit 0).
- **Two `react-hooks/set-state-in-effect` warnings** in `use-graph-sync.ts` — intentional (event-like status-transition side effects mirroring `report-status-poller.tsx`); warnings only, gate passes.

## Known Stubs
None. The status poller hits the real `GET /status` route, the controller triggers the real `POST /api/sync` endpoint, the staleness gate reads the real `GET /api/settings/sync` setting and the real `SyncState` timestamp, and the toggle drives 24-04's fully-implemented `showUnreachable` scene ghosting. State surfaces render fixed UI-SPEC copy plus the parsed retry-at time only.

## Threat Flags
None. No new network endpoint — Refresh/trigger call ONLY the existing authenticated (401), per-user lock-guarded (409), rate-limited `POST /api/sync/repo/[owner]/[name]`; the poller reads ONLY the ownership-scoped `GET .../status` with `credentials:"include"` and no client-supplied repo id (T-24-05-01/02). `classifySyncError` never surfaces the raw `lastError`; state surfaces render only fixed copy + a parsed time as React-auto-escaped text, no `dangerouslySetInnerHTML` (T-24-05-03). Polling self-stops off {queued,running} and pauses on hidden tabs (T-24-05-04). Zero npm deps, zero shadcn blocks, schema read-only.

## Self-Check: PASSED
All 8 created files exist on disk; all 3 task commits (12ee8ca, cad83f9, 130399e) are present in the git log.

---
*Phase: 24-gitgowen-graph-ui*
*Completed: 2026-07-10*
