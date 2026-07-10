---
phase: 24-gitgowen-graph-ui
plan: 03
subsystem: ui
tags: [pixi, pixi-viewport, webgl, virtualization, object-pool, theming, oklch, layout]

# Dependency graph
requires:
  - phase: 24-01
    provides: "usePixiApp leak-free Pixi v8 lifecycle, pixi-viewport pan/zoom, useGraphLayout grid->pixel seam, CommitGraphPanel stage, loadGraphData DTO"
  - phase: 23-gitgowen-layout-engine
    provides: "Position/Edge/LayoutResult + LAYOUT_SPACING via the @/lib/graph/layout barrel"
provides:
  - "theme-colors.ts: readLaneColors()/cssColorToNumber()/laneColorFor() — CSS --chart-1..5 as the single palette source (D-11/D-12)"
  - "scene/scene-math.ts: Pixi-free window math + laneX/rowY + bezierControlPoints + defaultBranchDisplayLane (GRAPH-05/08)"
  - "use-viewport-cull.ts: MAX_LIVE=500 row-window cull + object pool (reconcileVisible/attachViewportCull)"
  - "scene/dots.ts: pooled tintable Sprites over one shared circle texture (GRAPH-03)"
  - "scene/edges.ts: curved bezier merge strokes, sha-joined, parent-lane colored (GRAPH-03)"
  - "CommitGraphPanel scene + cull + in-place theme re-tint (GRAPH-03/05/08/11)"
  - "GraphDataDTO.defaultBranchHeadSha — default-branch head threaded for the GRAPH-08 leftmost swap"
affects: [24-04, 24-05, 24-06, 24-07]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "CSS-as-single-palette: readLaneColors() reads --chart-1..5 off documentElement per [data-theme]; no parallel TS palette (D-12)"
    - "Hand-rolled row-window virtualization: window size is a function of viewport height, not commit count -> bounded live objects (GRAPH-05)"
    - "Object pool of tintable Sprites over ONE shared white-circle texture; re-color = per-sprite .tint (no Graphics.clear() storm, Pitfall 3)"
    - "Display-lane swap (0<->defaultLane bijection) pins the default branch leftmost at render time without touching Phase 23 persisted lanes (GRAPH-08)"
    - "In-place theme re-tint effect keyed on useTheme().theme -> readLaneColors -> .tint; NO app.destroy, NO Pixi remount (GRAPH-11)"

key-files:
  created:
    - src/components/graph/theme-colors.ts
    - src/components/graph/theme-colors.test.ts
    - src/components/graph/scene/scene-math.ts
    - src/components/graph/scene/scene-math.test.ts
    - src/components/graph/use-viewport-cull.ts
    - src/components/graph/use-viewport-cull.test.ts
    - src/components/graph/scene/dots.ts
    - src/components/graph/scene/edges.ts
    - .planning/phases/24-gitgowen-graph-ui/deferred-items.md
  modified:
    - src/app/(viewer)/[owner]/[repo]/graph/CommitGraphPanel.tsx
    - src/app/(viewer)/[owner]/[repo]/graph/graph-data.ts
    - src/app/(viewer)/[owner]/[repo]/graph/__tests__/graph-data.test.ts

key-decisions:
  - "CommitGraphPanel.tsx lives at the route dir (src/app/(viewer)/[owner]/[repo]/graph/), NOT src/components/graph/ as the plan frontmatter listed — used the actual 24-01 location."
  - "Threaded the default-branch head sha through loadGraphData (new DTO field defaultBranchHeadSha) — Phase 23 does not pin the default branch to lane 0, so GRAPH-08 needs it. Same repoId scope, no new data path (T-24-03-04)."
  - "Scene built imperatively in an effect keyed on the viewport (stored in state) + layout — not via a top-level useViewportCull hook — because 24-01 exposes the viewport through usePixiApp's onReady callback, not React state. The named useViewportCull hook is still exported (delegates to the pure attachViewportCull core the panel uses)."
  - "Unreachable ghosts are hidden by default in 24-03 (filtered out of the cull + edges); the 0.35 ghost-alpha styling is pre-wired in dots.ts/edges.ts so the 24-04 reveal toggle only flips visibility."

requirements-completed: [GRAPH-03, GRAPH-05, GRAPH-08, GRAPH-11]

# Metrics
duration: ~14min
completed: 2026-07-10
status: complete
---

# Phase 24 Plan 03: GitGowen Core Scene (dots, curved edges, culling, theming) Summary

**Lane-colored pooled commit dots + curved bezier merge strokes, virtualized to ≤500 live Pixi objects by a hand-rolled row-window cull + object pool, with the default branch swapped to the leftmost lane and runtime `--chart-1..5` theme colors that re-tint every dot/stroke in place across all 6 synthwave themes with zero Pixi remount.**

## Performance
- **Duration:** ~14 min
- **Tasks:** 3 (all autonomous, all `tdd="true"`)
- **Files:** 11 code files (8 created, 3 modified) + 1 planning doc (deferred-items.md)

## Accomplishments
- **GRAPH-11 / D-11 / D-12 — runtime theme colors (`theme-colors.ts`):** `readLaneColors()` reads `--chart-1..5` off `document.documentElement` (the `[data-theme]` carrier) so CSS stays the single palette source — no parallel TS palette. `cssColorToNumber()` has a jsdom-safe `#rrggbb` fast-path, a browser Canvas2D `oklch → hex` round-trip, and a NaN-proof fallback (`0x808080`, T-24-03-02). `laneColorFor()` cycles lanes mod-5 (D-11).
- **GRAPH-05 — virtualization (`scene-math.ts` + `use-viewport-cull.ts`):** `computeVisibleRowWindow` yields 10 visible rows + 20 overscan, clamped to `[0, rowCount-1]`; the window size depends on the (fixed) viewport height, not the commit count, so the live set is bounded. `use-viewport-cull` adds a hard `MAX_LIVE = 500` cap (`reconcileVisible` clamps the target set) and an object pool driven by `attachViewportCull`, which subscribes the recull to the 24-01 viewport `moved`/`zoomed` events.
- **GRAPH-03 — dots + curved edges (`scene/dots.ts`, `scene/edges.ts`):** dots are pooled `Sprite`s over ONE shared white-circle texture (`app.renderer.generateTexture`, `eventMode:"static"`), re-colored by `.tint` (no per-frame geometry). Edges live in a single `Graphics`: each stroke joins `childSha`/`parentSha` through a `Map<sha, Position>`, curves via `bezierControlPoints` (both control points on the vertical midline), and is colored by the PARENT display-lane (`--chart-{(toLane%5)+1}`, UI-SPEC).
- **GRAPH-08 — default branch leftmost (`defaultBranchDisplayLane`):** a lane `0 ↔ defaultLane` bijection maps display lanes at render time (`x = laneGutter` for the default branch) without mutating Phase 23's persisted lanes. `defaultLane` is resolved from the newly-threaded `defaultBranchHeadSha`.
- **GRAPH-11 integration (`CommitGraphPanel.tsx`):** the scene is built in an effect keyed on the viewport (held in state) + layout — never the Pixi mount effect, so the WebGL context is never churned. A separate effect keyed on `useTheme().theme` re-reads the lane colors and reassigns `.tint` on live dots + re-strokes edges IN PLACE, with no `app.destroy` and no remount.

## Task Commits
1. **Task 1: Runtime theme colors + mod-5 lane cycling (GRAPH-11/D-11/D-12)** — `b0ea730` (feat)
2. **Task 2: Viewport cull + object pool keep live objects ≤500 (GRAPH-05)** — `d3f965a` (feat)
3. **Task 3: Lane dots + curved edges + default-leftmost + in-place re-tint (GRAPH-03/08/11)** — `c649125` (feat)

_All three tasks were TDD (test + impl committed together per task); no plan-level TDD gate mode was active._

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] CommitGraphPanel.tsx path reconciliation**
- **Found during:** Task 3
- **Issue:** The plan frontmatter listed `src/components/graph/CommitGraphPanel.tsx`, but 24-01 created the panel at `src/app/(viewer)/[owner]/[repo]/graph/CommitGraphPanel.tsx`.
- **Fix:** Modified the actual 24-01 file in place; no duplicate created.
- **Files modified:** src/app/(viewer)/[owner]/[repo]/graph/CommitGraphPanel.tsx
- **Commit:** c649125

**2. [Rule 2 - Missing Critical] Default-branch head sha threaded for GRAPH-08**
- **Found during:** Task 3
- **Issue:** GRAPH-08 requires knowing which lane is the default branch, but `GraphDataDTO` carried no branch data and Phase 23 does NOT pin the default branch to lane 0. Without it, the leftmost-lane swap cannot be computed.
- **Fix:** Added `defaultBranchHeadSha: string | null` to the DTO and a repoId-scoped `prisma.branch.findFirst({ where:{ repoId, isDefault:true } })` inside the existing `loadGraphData` (same ownership gate, no new data path — T-24-03-04). `page.tsx`/`graph-client.tsx` were untouched (the field rides the existing `data` prop). Updated `graph-data.test.ts` with a `branch` mock + a `defaultBranchHeadSha` assertion to keep the 24-01 ownership-scoping test green (5/5).
- **Files modified:** src/app/(viewer)/[owner]/[repo]/graph/graph-data.ts, src/app/(viewer)/[owner]/[repo]/graph/__tests__/graph-data.test.ts
- **Commit:** c649125

**3. [Reconciliation] Cull wired imperatively via `attachViewportCull`, not a top-level hook**
- **Found during:** Task 3
- **Issue:** The plan describes `useViewportCull` as a React hook that owns the pool, but 24-01 exposes the `pixi-viewport` instance through `usePixiApp`'s `onReady` callback (created imperatively), not as React state a hook could consume at top level.
- **Fix:** Factored the tested pure core (`reconcileVisible`) + an imperative `attachViewportCull(viewport, positions, opts)` that the panel calls inside its scene effect (viewport held in state). `useViewportCull` is still exported (thin React wrapper delegating to `attachViewportCull`) so the artifact contract holds.
- **Files modified:** src/components/graph/use-viewport-cull.ts, src/app/(viewer)/[owner]/[repo]/graph/CommitGraphPanel.tsx
- **Commit:** d3f965a / c649125

**Total deviations:** 3 (2 auto-fixed blocking/critical, 1 API-shape reconciliation). No scope creep beyond what GRAPH-08 required.

## Verification
- `npx vitest run src/components/graph` — **24/24 green** (theme-colors 5, scene-math 13, use-viewport-cull 6... incl. 24-01's use-graph-layout).
- `npx vitest run .../graph-data.test.ts` — **5/5 green** (ownership scoping intact + new default-branch assertion).
- `npx tsc --noEmit` — **clean** (panel + scene modules type-check against the 24-01 seams and Phase 23 layout types).
- `npx eslint` on every 24-03 file — **clean (exit 0)**.

## Deferred Issues
- **Pre-existing eslint error in unmodified `use-pixi-app.ts:34`** (`react-hooks/refs`: "Cannot access refs during render" — a 24-01 file). Out of scope for 24-03; logged to `deferred-items.md`. Every 24-03 file lints clean.
- **WebGL visual pass** (lane colors, curved strokes, default-branch-leftmost, ≤500 live objects while panning a 2k+/5k repo, flicker-free re-tint across all 6 themes, no "Too many WebGL contexts") is not jsdom-testable (RESEARCH Pitfall 5) — deferred to 24-07 UAT per the plan.

## Known Stubs
None. `dots.ts`/`edges.ts` render real data from the 24-01 positions/edges seam. Unreachable (ghost) commits are intentionally hidden by default in 24-03 (D-08/D-09) — the 0.35 ghost-alpha styling is pre-wired and the interactive reveal toggle is scoped to 24-04. No text is rendered this plan (chips/labels are 24-04; tooltips/drawer are 24-06).

## Threat Flags
None. Rendering-only plan; no new network endpoint, auth path, or trust-boundary schema change. The only external strings consumed are the app's own `--chart-*` CSS tokens (guarded with a fallback, T-24-03-02); commit `sha` values are used solely as `Map` keys and numeric positions, never in any HTML/DOM sink. The added `loadGraphData` branch query stays inside the existing repoId ownership scope (T-24-03-04).

## Self-Check: PASSED
All 10 core files exist on disk; all 3 task commits (b0ea730, d3f965a, c649125) are present in the git log.

---
*Phase: 24-gitgowen-graph-ui*
*Completed: 2026-07-10*
