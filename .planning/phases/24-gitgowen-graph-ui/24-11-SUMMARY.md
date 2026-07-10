---
phase: 24-gitgowen-graph-ui
plan: 11
subsystem: ui
tags: [react, svg, graph, gitkraken, theming, row-list, virtualization-shaped]

# Dependency graph
requires:
  - phase: 23-gitgowen-layout-engine
    provides: pure lane/row layout engine (Position/Edge, computeAndPersistLayout, LAYOUT_SPACING)
  - phase: 24-gitgowen-graph-ui
    provides: loadGraphData DTO, scene-math (bezier/displayLane/sanitize), theme-colors (readLaneColors/laneColorFor), badge-palette, avatar-url, GraphToolbar, use-graph-sync, graph-states
provides:
  - Row-per-commit list + SVG graph gutter renderer (src/components/graph/row-graph/*) driven by the real GraphDataDTO
  - Pure row/gutter view-models + geometry (parseConventionalSubject, buildRowItems, layoutRowItems, buildGutterModel)
  - Additive derived `description` field on GraphCommitMetaDTO (first body line; no new query)
  - graph-client now renders RowGraphPanel (route shows the row-graph, not the Pixi canvas)
  - GRAPH-11 in-place theme re-tint for a DOM+SVG (non-Pixi) renderer
affects: [24-12-interactions-virtualization, 24-13-pixi-retirement, gsd-verify-work, 24-UAT-CHECKLIST]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "One shared per-item offset model (top/height) joins DOM rows to the SVG gutter overlay so they stay pixel-aligned; absolute per-item positioning is virtualization-shaped for 24-12"
    - "Geometry carries lane INDEX only (never a color); theme re-tint is a pure color remap at render via laneColors prop"
    - "GRAPH-11 re-tint via useMemo keyed on the active theme (readLaneColors re-read during render) — no panel remount, no geometry rebuild"

key-files:
  created:
    - src/components/graph/row-graph/row-graph-model.ts
    - src/components/graph/row-graph/row-graph-geometry.ts
    - src/components/graph/row-graph/RowGraphGutter.tsx
    - src/components/graph/row-graph/CommitRow.tsx
    - src/components/graph/row-graph/RowGraphList.tsx
    - src/components/graph/row-graph/RowGraphPanel.tsx
  modified:
    - src/app/(viewer)/[owner]/[repo]/graph/graph-data.ts
    - src/app/(viewer)/[owner]/[repo]/graph/graph-client.tsx

key-decisions:
  - "SVG (not canvas) gutter overlay, DOM rows for real selectable text — matches the approved 24-REDESIGN-MOCKUP.html structure"
  - "Full-list render (no virtualization); the absolute offset model is deliberately virtualization-shaped for 24-12"
  - "GRAPH-11 re-tint implemented as useMemo(theme) deriving laneColors during render (React-recommended over setState-in-effect); ThemeProvider writes data-theme synchronously before re-render so CSS re-read is correct"
  - "Reused scene-math bezier/defaultBranchDisplayLane/sanitizeChipLabel + theme-colors readLaneColors/laneColorFor; no re-implementation of curve/lane-swap/color logic"
  - "Type badge color from theme-INDEPENDENT badge-palette (D-13); tag chips shape-distinct via asymmetric radius (GRAPH-07/D-14); default-branch HEAD chip filled distinctly (GRAPH-06)"
  - "Pixi/CommitGraphPanel left untouched as compilable dead code (retirement is 24-13) to keep the vitest gate green"

patterns-established:
  - "Row-graph renderer: pure model/geometry modules (jsdom/node-safe) + presentational SVG/DOM components + a composing panel that owns theme + sync wiring"

requirements-completed: [GRAPH-02, GRAPH-03, GRAPH-06, GRAPH-07, GRAPH-08, GRAPH-09, GRAPH-10, GRAPH-11, GRAPH-12]

coverage:
  - id: D1
    description: "Derived `description` field on GraphCommitMetaDTO (first non-empty body line; empty for single-line message; no new query)"
    requirement: "GRAPH-09"
    verification:
      - kind: unit
        ref: "src/app/(viewer)/[owner]/[repo]/graph/__tests__/graph-data.test.ts#returns layout data for an owned repo and scopes every read by repoId"
        status: pass
    human_judgment: false
  - id: D2
    description: "Pure row view-models: parseConventionalSubject, relativeTime, dayLabelFor, buildRowItems (ordering, reachability filter, day separators, safe empties)"
    verification:
      - kind: unit
        ref: "src/components/graph/row-graph/row-graph-model.test.ts"
        status: pass
    human_judgment: false
  - id: D3
    description: "Pure gutter geometry: offset model (layoutRowItems) + dots/merges/edges/lane-spans (buildGutterModel) with GRAPH-08 default-lane swap and ghost handling"
    requirement: "GRAPH-03"
    verification:
      - kind: unit
        ref: "src/components/graph/row-graph/row-graph-geometry.test.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "RowGraphList renders rows + aligned SVG gutter: subject/scope/description/badge/avatar/time, branch+tag chips, dot placement at lane-x/row-y, merge core, ghost dim, lane recolor on laneColors change"
    requirement: "GRAPH-06"
    verification:
      - kind: unit
        ref: "src/components/graph/row-graph/RowGraphList.test.tsx"
        status: pass
    human_judgment: false
  - id: D5
    description: "RowGraphPanel: reused toolbar/sync/state precedence, N-row render, Show-rewritten ghost reveal + reset (D-08), theme re-tint in place (GRAPH-11), empty state (GRAPH-02/12); graph-client wired to RowGraphPanel"
    requirement: "GRAPH-11"
    verification:
      - kind: unit
        ref: "src/components/graph/row-graph/RowGraphPanel.test.tsx"
        status: pass
    human_judgment: false
  - id: D6
    description: "Visual/render fidelity vs 24-REDESIGN-MOCKUP.html across all six themes: SVG gutter dots-in-lanes with default branch leftmost, curved edges, chips/badges/avatars/times, live 6-theme recolor with no panel remount"
    requirement: "GRAPH-11"
    verification: []
    human_judgment: true
    rationale: "SVG render fidelity and the 6-theme in-place recolor are visual judgments (oklch → Canvas2D pixel path only resolves in a real browser, not jsdom). Flagged for Lane A human UAT."

# Metrics
duration: 14min
completed: 2026-07-10
status: complete
---

# Phase 24 Plan 11: GitGowen Row-Graph Renderer Summary

**GitKraken-style row-per-commit list + SVG graph gutter that renders the real GraphDataDTO with live 6-theme re-tint, replacing the Pixi canvas at the route level (Pixi retired later in 24-13).**

## Performance

- **Duration:** 14 min
- **Started:** 2026-07-10T16:59:26Z
- **Completed:** 2026-07-10T17:13:08Z
- **Tasks:** 3
- **Files modified:** 13 (10 created, 3 modified)

## Accomplishments
- New `src/components/graph/row-graph/*` renderer: pure models + geometry, an SVG gutter, a commit row, a list, and a composing panel — all driven by the real ownership-scoped DTO.
- The `/{owner}/{repo}/graph` route now renders the row-graph (graph-client dynamic-imports RowGraphPanel); the SVG gutter draws vertical lane lines, initials/merge dots, and curved bezier edges with the default branch pinned leftmost (GRAPH-08).
- Live GRAPH-11 theme re-tint: switching any of the six themes recolors the gutter lanes/dots/edges + branch chips in place with no panel remount and no geometry rebuild; type badges stay theme-independent (D-13).
- Show-rewritten toggles ghosted (dimmed) rows/dots and resets off per visit (D-08); loading/empty/rate-limit/network surfaces reuse the existing graph-states (GRAPH-02/12).
- Additive derived `description` field on the DTO (first body line of the already-selected message; no new query/data path — T-24-11-03).

## Task Commits

1. **Task 1: Pure row/gutter models + geometry (+ additive DTO description)** — `4e0bc42` (feat)
2. **Task 2: SVG gutter + commit row + list (presentational)** — `467ad7e` (feat)
3. **Task 3: RowGraphPanel composition + theme re-tint + wire graph-client** — `9e5684b` (feat)

_TDD tasks: tests + implementation committed together per task (single feat commit) on the sequential main-tree executor._

## Files Created/Modified
- `src/components/graph/row-graph/row-graph-model.ts` — pure VMs: parseConventionalSubject, relativeTime, dayLabelFor, buildRowItems (+ RowItem/CommitRowVM types)
- `src/components/graph/row-graph/row-graph-geometry.ts` — geometry constants, gutterX/gutterWidth, layoutRowItems, buildGutterModel
- `src/components/graph/row-graph/RowGraphGutter.tsx` — SVG gutter (lane lines, bezier edges, ring/merge/initials dots); colors from laneColors prop
- `src/components/graph/row-graph/CommitRow.tsx` — 4-column mockup grid: chips, message (subject/scope/desc), theme-independent badge, avatar, time
- `src/components/graph/row-graph/RowGraphList.tsx` — sticky header + absolute per-item rows + gutter overlay on the shared offset model
- `src/components/graph/row-graph/RowGraphPanel.tsx` — composes GraphToolbar + useGraphSync + graph-states precedence; GRAPH-11 laneColors + memoized models
- `src/app/(viewer)/[owner]/[repo]/graph/graph-data.ts` — added derived `description` to GraphCommitMetaDTO (no new query)
- `src/app/(viewer)/[owner]/[repo]/graph/graph-client.tsx` — dynamic-import target swapped from CommitGraphPanel to RowGraphPanel (ssr:false retained)
- Test files: row-graph-model.test.ts, row-graph-geometry.test.ts, RowGraphList.test.tsx, RowGraphPanel.test.tsx, graph-data.test.ts (updated)

## Decisions Made
- SVG gutter + real DOM rows (not canvas) — matches the approved mockup, keeps commit text selectable/focusable for 24-12.
- One shared per-item offset model joins DOM rows to the SVG overlay; absolute positioning is virtualization-shaped for 24-12 (full-list render for now).
- GRAPH-11 re-tint via `useMemo` keyed on the active theme (derive laneColors during render) rather than setState-in-effect — the React-recommended pattern, avoids cascading renders; ThemeProvider writes `data-theme` synchronously before re-render so the CSS re-read is correct.
- Reused scene-math (bezier/defaultBranchDisplayLane/sanitizeChipLabel) + theme-colors (readLaneColors/laneColorFor) — no curve/lane-swap/color re-implementation.

## Deviations from Plan

None — plan executed exactly as written. One minor lint-driven refinement within Task 3 (not a scope deviation): the plan described the GRAPH-11 re-tint as a mount effect + a theme-keyed effect calling `setLaneColors`; the project's `react-hooks/set-state-in-effect` lint rule flags synchronous setState-in-effect. Implemented the same behavior as a `useMemo` keyed on `theme` (derive-during-render), which is the React-recommended equivalent, keeps eslint clean, and preserves the "no remount, no geometry rebuild" contract. Behavior and tests are identical.

## Issues Encountered
- RowGraphList test initially asserted `getByText("row graph")` on the subject, which renders as split text nodes (`feat` + scope span + `: ` + rest). Switched to a `container.textContent` contains-assertion for the reconstructed subject and a `data-badge` query for the type badge. Resolved within Task 2.

## Known Stubs
None — every column renders from real DTO data (chips, message, badge, avatar, time, gutter geometry). No hardcoded/placeholder data paths.

## Threat Flags
None — no new network endpoint, auth path, or trust-boundary surface. Third-party strings (subject, scope, description, ref names, initials) render only as escaped React text children; the security grep gate (`dangerouslySetInnerHTML` in src/components/graph/row-graph) returns zero matches (T-24-11-01). Ref-name chip labels pass through the reused `sanitizeChipLabel` (T-24-11-02). The `description` field is the viewer's own ownership-scoped data (T-24-11-03).

## User Setup Required
None — no external service configuration.

## Next Phase Readiness
- 24-12 (interactions + virtualization): the absolute per-item offset model and real-DOM rows are ready for row-click/`?c=` deep-link/drawer-dock + `@tanstack/react-virtual` windowing (already a dependency).
- 24-13 (Pixi retirement): CommitGraphPanel + all Pixi scene modules remain untouched compilable dead code — safe to delete once the row-graph is UAT-confirmed.
- **Human UAT (flag for Lane A re-test):** SVG render fidelity vs the mockup and the 6-theme in-place recolor are visual judgments (the oklch → Canvas2D pixel path only resolves in a real browser). Verify: dots sit in their lanes with the default branch leftmost, chips/badges/avatars/times populate, and switching all six themes recolors the gutter + chips with no panel remount.

## Self-Check: PASSED

- All 6 created source files verified present on disk.
- 24-11-SUMMARY.md verified present.
- All 3 task commits (`4e0bc42`, `467ad7e`, `9e5684b`) verified in git history.
- Verification gates: `npx tsc --noEmit` clean; `npx vitest run src/components/graph/row-graph "src/app/(viewer)/[owner]/[repo]/graph"` 36/36 green; `npx eslint` clean on all changed files; security grep (`dangerouslySetInnerHTML`) 0 matches; Pixi/CommitGraphPanel untouched.

---
*Phase: 24-gitgowen-graph-ui*
*Completed: 2026-07-10*
