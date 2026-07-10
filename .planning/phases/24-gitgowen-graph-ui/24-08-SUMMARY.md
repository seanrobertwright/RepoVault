---
phase: 24-gitgowen-graph-ui
plan: 08
subsystem: ui
tags: [next-link, lucide, react, github-viewer, gitgowen, navigation, vitest, jsdom]

# Dependency graph
requires:
  - phase: 24-gitgowen-graph-ui
    provides: "auth+ownership-scoped /{owner}/{repo}/graph RSC route + loadGraphData (24-01), rendered CommitGraphPanel/CommitDrawer (24-03/24-04/24-06)"
provides:
  - "Graph reachability from the PRIMARY slide-in repo viewer (GitHubViewerPane) — a 'Graph' tab that navigates to the existing /{owner}/{repo}/graph route"
  - "Closes the test-2 major UAT reachability gap (GRAPH-01)"
affects: [24-07, gitgowen-graph-ui-uat, github-viewer]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Discriminated-union tab items ({id:Tab} | {id:'graph',href:string}) let a navigation entry coexist with inline-content tabs in one .map without polluting the Tab union or the content ternary"
    - "next/link passthrough mock + ResizeObserver stub + catch-all not-ok fetch + ToastProvider + QueryClientProvider = the jsdom render harness for the heavy GitHubViewerPane"

key-files:
  created:
    - src/components/github-viewer/GitHubViewerPane.test.tsx
  modified:
    - src/components/github-viewer/GitHubViewerPane.tsx

key-decisions:
  - "Approach A (navigate to the existing route via <Link>), NOT inline rendering — reuses the server-only ownership-scoped loadGraphData verbatim, zero new client-fetchable data path / IDOR surface"
  - "Graph entry stays OUT of the Tab union and the L509-606 content ternary — it navigates, it is not inline content (avoids a fall-through-to-About bug)"
  - "Narrow the tab union with `\"href\" in tab`, not `tab.href` truthiness — the latter did not narrow (empty-string edge → TS2345)"

patterns-established:
  - "Pattern: a link-styled tab reuses the exact inactive-tab className idiom so it reads as a tab while navigating away"

requirements-completed: [GRAPH-01]

coverage:
  - id: D1
    description: "GitHubViewerPane renders a visible 'Graph' tab (after Commits) that links to /{owner}/{repo}/graph, making the GitGowen graph reachable from the primary slide-in viewer all dashboard surfaces open"
    requirement: "GRAPH-01"
    verification:
      - kind: unit
        ref: "src/components/github-viewer/GitHubViewerPane.test.tsx#renders a Graph link pointing at the graph route"
        status: pass
    human_judgment: false
  - id: D2
    description: "End-to-end reachability in the live app: open a vault repo from a dashboard surface → pane shows Graph tab after Commits → clicking lands on the rendered /{owner}/{repo}/graph (re-runs UAT test 2 / Lane B)"
    requirement: "GRAPH-01"
    verification: []
    human_judgment: true
    rationale: "Cross-page client navigation into an auth+ownership-gated RSC route against a real vault repo requires a human driving the live app with an authenticated session — the jsdom test proves the link target, not the live navigation + rendered graph."

# Metrics
duration: ~10min
completed: 2026-07-10
status: complete
---

# Phase 24 Plan 08: GitGowen Graph Reachability (gap closure) Summary

**Added a 'Graph' tab to GitHubViewerPane that Next.js-`<Link>`s to the existing `/{owner}/{repo}/graph` route — making the GitGowen commit graph reachable from the primary slide-in viewer every dashboard surface opens (closes UAT test-2 gap GRAPH-01).**

## Performance

- **Duration:** ~10 min
- **Started:** 2026-07-10T14:40:00Z (approx)
- **Completed:** 2026-07-10T14:50:00Z
- **Tasks:** 2
- **Files modified:** 2 (1 modified, 1 created)

## Accomplishments
- The GitGowen graph is now reachable from `GitHubViewerPane` — a visible "Graph" tab (Network icon, positioned immediately after Commits per the D-01 route-viewer order) navigates to `/{repo.owner}/{repo.name}/graph`.
- Reuses the proven auth + server-only ownership-scoped `loadGraphData` route verbatim (Approach A) — zero new data path, zero new authorization surface; a non-vault repo still resolves to the route's existing `notFound()` server-side.
- The pane's 13 inline content tabs, the `Tab` union, and the L509-606 `activeTab` content ternary are byte-unchanged — the Graph entry navigates via `<Link>`, it is not a new inline-content tab.
- A jsdom component test proves the Graph link renders with `href="/octocat/hello-world/graph"`, transitively confirming Task 1.

## Task Commits

Each task was committed atomically:

1. **Task 1: Add the Graph entry point to GitHubViewerPane** - `2156c0a` (feat)
2. **Task 2: Component test — Graph entry renders and points to graph route** - `51c1f81` (test)

**Plan metadata:** committed with this SUMMARY (docs: complete plan)

## Files Created/Modified
- `src/components/github-viewer/GitHubViewerPane.tsx` - Imported `Link` (next/link) + `Network` (lucide); widened the `tabs` array to a discriminated union so a Graph entry (`href: /${repo.owner}/${repo.name}/graph`) sits after Commits; the `.map` renders `<Link>` for the graph entry (narrowed via `"href" in tab`) and the existing `<button>` for inline-content tabs.
- `src/components/github-viewer/GitHubViewerPane.test.tsx` - New jsdom test: renders the pane and asserts the Graph `link` role has `href="/octocat/hello-world/graph"`; scaffolds ResizeObserver stub, catch-all not-ok fetch, next/link passthrough mock, `ToastProvider`, and `QueryClientProvider`.

## Decisions Made
- **Approach A (navigate, don't inline):** the destination route already re-validates ownership server-side (`prisma.repo.findFirst({ where: { fullName, userId } })` → `notFound()`), so a `<Link>` reuses that gate with no new client-fetchable endpoint. Inline rendering (Approach B) would have re-implemented the IDOR gate — strictly more surface and risk.
- **Keep the Graph entry out of the `Tab` union / content ternary:** it navigates away and unmounts the dashboard page (and the Sheet), so adding it to `activeTab` state would be dead state and risk a fall-through-to-About bug.
- **`"href" in tab` narrowing over `tab.href` truthiness:** with a `{id:Tab} | {id:'graph',href:string}` union, `tab.href ?` failed to narrow the button branch (`href` could be an empty string), producing `TS2345` on `setActiveTab(tab.id)`. The `in`-operator discriminant narrows cleanly and keeps `setActiveTab` fully typed.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Added a `QueryClientProvider` wrapper to the component test**
- **Found during:** Task 2 (component test)
- **Issue:** The plan's test scaffolding specified `ToastProvider` (for `CloneOptions`'s `useToast`) but not react-query. The pane's `FollowUserButton` child calls `useQuery` (`useFollowedUsers`), which threw `No QueryClient set, use QueryClientProvider to set one` and crashed the render.
- **Fix:** Wrapped the render in `<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>` (outside `ToastProvider`). No production code changed.
- **Files modified:** src/components/github-viewer/GitHubViewerPane.test.tsx
- **Verification:** `npx vitest run src/components/github-viewer/GitHubViewerPane.test.tsx` → 1/1 green.
- **Committed in:** 51c1f81 (Task 2 commit)

---

**Total deviations:** 1 auto-fixed (1 blocking, test-infra only)
**Impact on plan:** The fix is confined to test scaffolding — the plan's researched note simply missed the `useQuery` child dependency. No production behavior change, no scope creep.

## Issues Encountered
- Initial `tsc` failure `TS2345` (`"graph" | Tab` not assignable to `SetStateAction<Tab>`): the first attempt used `tab.href ?` as the render discriminant, which did not narrow the union (empty-string edge). Resolved by removing the phantom `href?: undefined` from the content-tab variant and narrowing with `"href" in tab`.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- **Unblocks 24-07 UAT test 2 / Lane B:** the graph is now reachable from the primary pane. Manual re-check during the `/gsd-verify-work` resume — open a vault repo from any dashboard surface → the pane shows a Graph tab after Commits → clicking lands on the rendered `/{owner}/{repo}/graph`.
- The `(viewer)` route, `graph-data.ts`, and `layout.tsx` are byte-unchanged (the route viewer still works).
- Phase 24 remains EXECUTING pending the human UAT run (Lanes A-E in 24-UAT-CHECKLIST.md).

## Self-Check: PASSED
- FOUND: src/components/github-viewer/GitHubViewerPane.tsx
- FOUND: src/components/github-viewer/GitHubViewerPane.test.tsx
- FOUND commit: 2156c0a
- FOUND commit: 51c1f81

## Verification Results
- `npx tsc --noEmit` — clean (0 errors, includes the new test file).
- `npx eslint src/components/github-viewer/GitHubViewerPane.tsx` — clean (0 errors; 7 pre-existing warnings unrelated to this change).
- `npx vitest run src/components/github-viewer/GitHubViewerPane.test.tsx` — 1/1 green.

---
*Phase: 24-gitgowen-graph-ui*
*Completed: 2026-07-10*
