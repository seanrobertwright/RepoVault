---
phase: 24-gitgowen-graph-ui
plan: 12
subsystem: ui
tags: [react, svg, graph, interactions, deep-link, virtualization, tanstack-virtual, inline-pane]

# Dependency graph
requires:
  - phase: 24-gitgowen-graph-ui
    provides: static row-graph renderer (24-11) — RowGraphPanel/List/Gutter/CommitRow, offset model, GraphDataDTO, CommitDrawer, use-commit-url-state, commit-drawer-data
provides:
  - Row selection → detail drawer, ?c={sha} deep-link (route), keyboard activation + focus/selected states
  - Virtualized row list + windowed gutter (@tanstack/react-virtual) for large repos (GRAPH-05/14)
  - Inline graph in the slide-in viewer (GitHubViewerPane Graph tab) via GET /api/sync/repo/[owner]/[name]/graph + useGraphData + GraphPaneContent
  - Controlled selection contract on RowGraphPanel (URL-bound on the route, local-state in the pane)
affects: [24-13-pixi-retirement, gsd-verify-work]

# Tech tracking
tech-stack:
  added: []          # @tanstack/react-virtual + @tanstack/react-query already deps
  patterns:
    - "RowGraphPanel selection is CONTROLLED (activeSha / onSelectCommit / onCloseCommit): the standalone route binds it to the validated ?c= URL state; the inline pane passes local useState so it never fights the dashboard URL-sync."
    - "Virtualizer uses exact estimateSize from the offset model, so its item offsets equal each row's `top` — DOM rows and the windowed SVG gutter stay pixel-aligned. The same visible window drives the gutter's visibleRange (edges carry yTop/yBottom); lane lines + full scroll height are preserved."
    - "Inline graph fetches the ownership-scoped DTO client-side (useGraphData → /api/sync/repo/.../graph, loadGraphData does the userId gate + 24-09 backfill), so it renders as a pane tab keeping dashboard chrome instead of navigating to the chrome-less route."
    - "installVirtualizerJsdom() shared test helper fires ResizeObserver with a real size + stubs scroll APIs; self-restoring to avoid cross-file prototype leak."

key-files:
  created:
    - src/app/api/sync/repo/[owner]/[name]/graph/route.ts
    - src/hooks/use-graph-data.ts
    - src/components/graph/GraphPaneContent.tsx
    - src/__tests__/helpers/virtualizer-jsdom.ts
  modified:
    - src/components/graph/row-graph/RowGraphPanel.tsx   # controlled selection + CommitDrawer wiring
    - src/components/graph/row-graph/RowGraphList.tsx     # virtualization + selection + deep-link scroll
    - src/components/graph/row-graph/CommitRow.tsx        # clickable/keyboard/selected row
    - src/components/graph/row-graph/RowGraphGutter.tsx   # visibleRange windowing
    - src/components/graph/row-graph/row-graph-geometry.ts # GutterEdge yTop/yBottom
    - src/app/(viewer)/[owner]/[repo]/graph/graph-client.tsx # URL selection controller
    - src/components/github-viewer/GitHubViewerPane.tsx  # Graph becomes an inline tab (no <Link>)

status: complete
verdict: "24-12 delivered and committed: interactions (select/deep-link/keyboard + drawer), virtualization, inline-in-pane, the pane drawer-persistence fix, and the polish — responsive detail DOCK (container-width based) + author-image-in-dot. The canvas-era hover-tooltip overlay was intentionally not ported (the row shows the info inline + chips keep native title + click opens full detail). Executed conversationally, not via the GSD executor, so there is no 24-12-PLAN.md."
---

# 24-12 — Interactions + virtualization + inline pane (execution summary)

Built directly (conversational execution, not a spawned executor) on top of the
24-11 static row-graph. Four committed increments:

## 1. Selection + `?c=` deep-link + detail drawer  (commit `b1761ee`)
- `CommitRow` is a keyboard-accessible button (`role=button`, `tabIndex`,
  Enter/Space), with a selected highlight + focus-visible ring.
- `RowGraphList` threads `activeSha`/`onSelectCommit`; scrolls the selected row
  into view.
- `RowGraphPanel` reuses the retired Pixi panel's contract verbatim —
  `deriveParents` / `parseClassification` for drawer inputs, `CommitDrawer`
  driven by `activeSha`. Same `resolveCommitSha` security gate (DRAWER-06).

## 2. Virtualization  (commit `5b0977d`)
- Row list windowed with `@tanstack/react-virtual`; the SAME visible window drives
  the gutter's `visibleRange` so only on-screen dots/edges are emitted (edges gained
  `yTop`/`yBottom`); lane lines + full scroll height preserved (GRAPH-05/14).
- Restructured to a static header above one scroll container; exact per-row sizes
  keep DOM rows and SVG gutter pixel-aligned. Deep-link uses `scrollToIndex(center)`.

## 3. Inline in the slide-in pane  (commit `6a21bea`)
- New `GET /api/sync/repo/[owner]/[name]/graph` returns the ownership-scoped DTO
  (`loadGraphData` gate + 24-09 lazy backfill).
- `useGraphData` + `GraphPaneContent` fetch it client-side and render the SAME
  `RowGraphPanel`. `GitHubViewerPane`: Graph joins the `Tab` union and is now an
  inline `activeTab` button, not a navigating `<Link>` — the graph slides in with
  the pane and keeps the dashboard side-nav (supersedes 24-08's navigate-away
  Approach A). Standalone `/graph` route left intact for direct links.

## 4. Pane drawer-persistence fix  (commit `d139566`)
- Bug: clicking a row opened the drawer, then it vanished — the inline graph's
  `openCommit` did `router.replace(?c=sha)` on the dashboard route, whose own
  URL-sync effect immediately re-pushed a URL rebuilt from filters+search only,
  stripping `?c=` → `activeSha` null → drawer closed.
- Fix: `RowGraphPanel` selection is now CONTROLLED. The route binds it to the
  `?c=` URL state (deep-linkable); the pane passes local `useState` and never
  touches the shared dashboard URL.

## Verification
- tsc clean throughout; graph + viewer suites green at each step (final 136/136
  for graph+viewer, 145/145 including sync routes).
- New tests: controlled-selection panel tests (click / Enter / active), virtualized
  list tests via the shared `installVirtualizerJsdom` helper, inline-tab pane test
  (button not link; click activates + fetches the DTO endpoint).

## Not done (remaining 24-12 scope)
- **Responsive detail dock** — dock the drawer content in a right rail on wide
  screens (`Sheet` stays on narrow). `CommitDrawer` is currently Sheet-only.
- **Hover tooltips** (`GraphTooltip`, GRAPH-15/DRAWER-08) and **author-image-in-dot**.
- Consequence to note: inside the pane the selection is not in the URL (not
  shareable from there); the standalone route keeps `?c=` deep-links.

## Follow-ups
- 24-13: retire Pixi (`CommitGraphPanel` + `scene/{dots,edges,chips,avatars,badges}`
  + `use-pixi-app`/`use-viewport-cull`/`use-graph-layout`, drop `pixi.js`/
  `pixi-viewport`, retire the Pixi e2e specs `graph-lifecycle`/`graph-drawer`).
- Human UAT still owed: 24-07 Task 5 (cost-cap) + the IDOR/XSS/artifact half of
  Task 6, plus visual confirmation of the inline graph.
