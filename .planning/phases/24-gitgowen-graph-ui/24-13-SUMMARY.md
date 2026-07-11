---
phase: 24-gitgowen-graph-ui
plan: 13
subsystem: ui
tags: [cleanup, pixi-retirement, dependency-removal, e2e, tech-debt]

# Dependency graph
requires:
  - phase: 24-gitgowen-graph-ui
    provides: SVG row-graph fully replaces the canvas at the route AND inline in the pane (24-11 renderer + 24-12 interactions/virtualization/inline/dock) — the Pixi tree was compilable dead code
provides:
  - Pixi renderer + deps fully removed; the row-graph is the sole graph implementation
  - Graph e2e specs re-pointed at the row-graph surface (canvas-lifecycle spec retired)
affects: [gsd-verify-work]

# Tech tracking
tech-stack:
  removed:
    - pixi.js
    - pixi-viewport
  patterns:
    - "The row-graph (SVG/DOM) is now the ONLY graph renderer. No WebGL/canvas lifecycle, no pan/zoom viewport, no imperative scene graph — geometry is pure functions (row-graph-geometry) and rendering is declarative SVG (RowGraphGutter) + DOM rows."
    - "The eslint LAYOUT-01 no-restricted-imports guard against pixi.js/@pixi/*/pixi-viewport is KEPT as a defensive regression fence (and documents the architectural intent) even though the packages are gone."

key-files:
  removed:
    - src/app/(viewer)/[owner]/[repo]/graph/CommitGraphPanel.tsx   # the Pixi panel
    - src/components/graph/use-pixi-app.ts                           # app.init/destroy lifecycle
    - src/components/graph/use-graph-layout.ts (+ .test.ts)          # grid→pixel seam
    - src/components/graph/use-viewport-cull.ts (+ .test.ts)         # ≤500 live-object cull
    - src/components/graph/scene/dots.ts                             # pooled tint sprites
    - src/components/graph/scene/edges.ts                            # bezier Graphics
    - src/components/graph/scene/chips.ts                            # branch/tag chips
    - src/components/graph/scene/avatars.ts                          # avatar texture layer
    - src/components/graph/scene/badges.ts                           # inline type pills
    - src/components/graph/GraphTooltip.tsx                          # canvas hover overlay
    - src/components/graph/tooltip-position.ts (+ .test.ts)          # overlay placement math
    - e2e/graph-lifecycle.spec.ts                                   # canvas leak / pan-zoom (Pixi-only)
  modified:
    - package.json / package-lock.json                              # drop pixi.js + pixi-viewport
    - e2e/graph-drawer.spec.ts                                      # graph-viewport → row-graph-surface
    - e2e/graph-uat-smoke.spec.ts                                   # drop legacy canvas-host fallback
    - src/app/(viewer)/[owner]/[repo]/graph/graph-client.tsx        # comment: "retired" not "dead until 24-13"
  kept:
    - src/components/graph/scene/scene-math.ts                      # bezierControlPoints / defaultBranchDisplayLane / sanitizeChipLabel (row-graph geometry deps)
    - src/components/graph/theme-colors.ts                          # readLaneColors / laneColorFor (GRAPH-11)
    - src/components/graph/scene/badge-palette.ts                   # theme-independent type→hex (GRAPH-13)
    - src/components/graph/scene/avatar-url.ts                      # SSRF-guarded avatar URL (author-image-in-dot)

status: complete
verdict: "24-13 complete: the Pixi renderer, its scene/hook cluster, the canvas hover-tooltip, and the pixi.js/pixi-viewport deps are removed now that the SVG row-graph is the sole graph renderer at both the route and inline in the pane. The pure survivors the row-graph depends on (scene-math, theme-colors, badge-palette, avatar-url) are kept. The Pixi-only canvas-lifecycle e2e spec is retired; the surviving drawer + smoke specs re-point at row-graph-surface. tsc clean; graph + sync suites green (134); pixi fully absent from the lockfile. Executed conversationally (no 24-13-PLAN.md), per the 24-REDESIGN-OUTLINE."
---

# 24-13 — Pixi retirement & cleanup (execution summary)

The 24-11 SVG row-graph replaced the Pixi canvas at the route, and 24-12 moved
it inline into the slide-in pane and added interactions/virtualization/dock. The
Pixi tree had been intentionally left as compilable dead code so the vitest gate
stayed green through 24-11/24-12. 24-13 removes it.

## What was removed
- **The renderer:** `CommitGraphPanel.tsx` (the only runtime consumer of the
  whole Pixi cluster).
- **Hooks:** `use-pixi-app` (app.init/destroy lifecycle), `use-graph-layout`
  (grid→pixel seam), `use-viewport-cull` (≤500 live-object cull) + their tests.
- **Scene modules:** `scene/{dots,edges,chips,avatars,badges}.ts` (these had no
  dedicated tests — only the pure survivors do).
- **Canvas hover overlay:** `GraphTooltip.tsx` + `tooltip-position.ts` (+ test).
  The hover tooltip was intentionally not ported (24-12): the row shows the info
  inline, chips keep a native `title`, and click opens the full detail.
- **Deps:** `pixi.js` + `pixi-viewport` from `package.json`; `npm install`
  pruned them from the lockfile (grep `pixi` in `package-lock.json` → 0).

## What was kept (pure survivors the row-graph still uses)
`scene/scene-math.ts` (bezier control points, default-branch lane swap, chip-label
sanitizer), `theme-colors.ts` (lane color read/map, GRAPH-11), `scene/badge-palette.ts`
(theme-independent type→hex, GRAPH-13), `scene/avatar-url.ts` (SSRF-guarded avatar
URL for the 24-12 author-image-in-dot).

The eslint **LAYOUT-01** `no-restricted-imports` guard on the layout engine was
kept — it now doubles as a regression fence against re-introducing Pixi.

## E2E
- **Retired** `graph-lifecycle.spec.ts` — it asserted Pixi-only invariants (exactly
  one leak-free WebGL canvas across nav cycles, pan/zoom clamp via
  `data-graph-center`/`data-graph-scale`). None apply to an SVG/DOM row-graph.
- **Kept + re-pointed** `graph-drawer.spec.ts` — its DRAWER-04/05/06 round-trip
  (deep-link `?c={sha}` opens the drawer, Esc closes, copy-SHA flips, malformed
  `?c=` opens nothing + fires no detail fetch) is still valid on the standalone
  route; swapped its one `graph-viewport` locator to `row-graph-surface`.
- **Cleaned** `graph-uat-smoke.spec.ts` — removed the now-dead
  `.or(graph-viewport)` legacy-canvas fallback branch.

## Verification
- `tsc --noEmit` clean (no dangling imports — CommitGraphPanel was the sole
  consumer of every deleted module).
- `vitest run src/components/graph src/app/api/sync` → 16 files / 134 tests green
  (down from 137 by exactly the 3 deleted Pixi test files).
- `pixi` absent from `package-lock.json`.

## Follow-ups
- Human UAT still owed: 24-07 Task 5 (cost-cap) + Task 6 (IDOR/XSS/artifact) +
  visual confirmation of the inline graph + dock.
- With 24-13 done, Phase 24 is code-complete → next is close Phase 24 → verify →
  complete milestone v1.3.
