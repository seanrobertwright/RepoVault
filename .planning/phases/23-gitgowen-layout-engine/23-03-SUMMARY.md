---
phase: 23-gitgowen-layout-engine
plan: 03
subsystem: graph-layout
tags: [layout-engine, active-lanes-packer, topo-sort, union-find, wcc, vitest-snapshot, determinism]

# Dependency graph
requires:
  - phase: 23-01
    provides: LayoutInput/LayoutResult/Position/Edge DTOs, LAYOUT_VERSION, LAYOUT_SPACING, five layout fixtures, ESLint no-framework guard
  - phase: 23-02
    provides: topoSort deterministic Kahn walk over the commit DAG
provides:
  - "layout(input, frozen?) — pure, framework-free, deterministic active-lanes packer returning { positions, edges, laneCount }"
  - "public layout barrel (index.ts) re-exporting layout, LAYOUT_VERSION, LAYOUT_SPACING, and DTO types"
  - "committed 5-fixture Vitest snapshot locking byte-identical engine output"
  - "optional frozen-positions parameter — the lock-and-append seam plan 04's persist.ts consumes"
affects: [23-04-persist, phase-24-renderer, useGraphLayout]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "pvigier active-lanes packer: first-parent continuation + lowest-index-free lane reuse"
    - "iterative union-find (union-by-min-index) for weakly-connected component bands in disjoint lane ranges"
    - "root-anchored rows via reversed topo emission order for append-stable layout"
    - "frozen-override lane/row authority layer (edges remapped from final lanes; identity when unfrozen so snapshots are unaffected)"

key-files:
  created:
    - src/lib/graph/layout/engine.ts
    - src/lib/graph/layout/index.ts
    - src/lib/graph/layout/__tests__/engine.test.ts
    - src/lib/graph/layout/__tests__/__snapshots__/engine.test.ts.snap
  modified: []

key-decisions:
  - "Zero-parent commits are the only length-0 case and are handled as roots (free the lane); the plan's 'assert parentShas.length >= 1' is implemented as a guard on the first-parent access path so roots do not throw"
  - "Components share the global row space (rows assigned once across all components) while occupying disjoint lane columns — matches the Open-Question-3 lane-range-offset arrangement"
  - "Frozen constraint applied as a final lane/row override authority; edges remapped from the final lane map (identity when unfrozen) so the committed snapshots stay byte-identical"

patterns-established:
  - "Active-lanes packer walks the topo order newest-first; a child reserves its parents' lanes before they are placed"
  - "Lane-range offset per weakly-connected component keeps orphan bands from sharing lane indices"
  - "Committed __snapshots__ directory is the byte-identical determinism lock — a second vitest run must pass without -u"

requirements-completed: [LAYOUT-01, LAYOUT-02, LAYOUT-04, LAYOUT-05, LAYOUT-06, LAYOUT-07, LAYOUT-09]

coverage:
  - id: D1
    description: "layout() returns framework-free { positions, edges, laneCount } importing only plan-01/02 leaves (LAYOUT-01)"
    requirement: LAYOUT-01
    verification:
      - kind: unit
        ref: "src/lib/graph/layout/__tests__/no-framework.test.ts (engine.ts + index.ts auto-covered)"
        status: pass
      - kind: other
        ref: "npx eslint src/lib/graph/layout (exit 0); npx tsc --noEmit (clean)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Deterministic byte-identical output locked by a committed 5-fixture snapshot; second run needs no -u (LAYOUT-02/09)"
    requirement: LAYOUT-02
    verification:
      - kind: unit
        ref: "src/lib/graph/layout/__tests__/engine.test.ts#is deeply equal across two runs on every fixture"
        status: pass
      - kind: unit
        ref: "src/lib/graph/layout/__tests__/__snapshots__/engine.test.ts.snap (stable on re-run)"
        status: pass
    human_judgment: false
  - id: D3
    description: "First-parent trunk continuation: merge child shares its parentShas[0] lane; linear stays single-lane (LAYOUT-04)"
    requirement: LAYOUT-04
    verification:
      - kind: unit
        ref: "src/lib/graph/layout/__tests__/engine.test.ts#first-parent trunk (LAYOUT-04)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Freed side lane reused so single-merge laneCount stays minimal at 2 (LAYOUT-05)"
    requirement: LAYOUT-05
    verification:
      - kind: unit
        ref: "src/lib/graph/layout/__tests__/engine.test.ts#lane reuse keeps laneCount minimal (LAYOUT-05)"
        status: pass
    human_judgment: false
  - id: D5
    description: "Octopus 3-parent merge yields 3 edges with 3 distinct toLane values, no parent dropped (LAYOUT-06)"
    requirement: LAYOUT-06
    verification:
      - kind: unit
        ref: "src/lib/graph/layout/__tests__/engine.test.ts#octopus merge (LAYOUT-06)"
        status: pass
    human_judgment: false
  - id: D6
    description: "Orphan weakly-connected components occupy disjoint lane ranges (LAYOUT-07)"
    requirement: LAYOUT-07
    verification:
      - kind: unit
        ref: "src/lib/graph/layout/__tests__/engine.test.ts#orphan bands occupy disjoint lane ranges (LAYOUT-07)"
        status: pass
    human_judgment: false
  - id: D7
    description: "unreachable flag carried straight from input to every Position (D-04)"
    verification:
      - kind: unit
        ref: "src/lib/graph/layout/__tests__/engine.test.ts#unreachable pass-through (D-04)"
        status: pass
    human_judgment: false
  - id: D8
    description: "Frozen constraint keeps frozen laneIdx/row and appends the new tip above max frozen row (D-01)"
    verification:
      - kind: unit
        ref: "src/lib/graph/layout/__tests__/engine.test.ts#frozen lock-and-append constraint (D-01)"
        status: pass
    human_judgment: false

# Metrics
duration: 5min
completed: 2026-07-09
status: complete
---

# Phase 23 Plan 03: Active-Lanes Layout Engine Summary

**pvigier-style active-lanes packer that emits deterministic { positions, edges, laneCount } with first-parent trunk preservation, lowest-index-free lane reuse, octopus + weakly-connected-component bands, unreachable pass-through, and an optional frozen lock-and-append seam — locked by a committed 5-fixture Vitest snapshot.**

## Performance

- **Duration:** 5 min
- **Started:** 2026-07-09T14:21:55Z
- **Completed:** 2026-07-09T14:26:33Z
- **Tasks:** 3
- **Files modified:** 4 (all created)

## Accomplishments
- `layout()` — the phase's net-new algorithm: topo-walk + union-find WCC bands + active-lanes packing, all iterative (no recursion), producing plain sorted arrays.
- First-parent trunk continuation (LAYOUT-04) and lowest-index-free lane reuse (LAYOUT-05) keep the graph stable and minimal across resync.
- Octopus support (LAYOUT-06): every parent from index 1..N-1 claims its own lane; no parent is ever dropped.
- Orphan bands (LAYOUT-07): weakly-connected components occupy disjoint lane ranges via a lane-range offset.
- Byte-identical determinism (LAYOUT-02/09) locked by a committed snapshot across all five fixtures; a second `vitest run` passes with no `-u`.
- Optional `frozen` parameter (D-01) — the lock-and-append seam plan 04's persist.ts will use without changing the engine signature.

## Task Commits

Each task was committed atomically:

1. **Task 1: Active-lanes packer engine** - `7101327` (feat)
2. **Task 2: Public barrel (index.ts)** - `c5251b0` (feat)
3. **Task 3: Engine unit + snapshot suite across all five fixtures** - `452b19d` (test)

_Note: Task 1 carried `tdd="true"`, but per the plan its automated test lives in Task 3 (engine.test.ts); Task 1 was verified with `tsc --noEmit` + `eslint` and locked by the Task 3 snapshot._

## Files Created/Modified
- `src/lib/graph/layout/engine.ts` - `layout(input, frozen?)` packer: topoSort walk, iterative union-find WCC bands, lane packing, root-anchored rows, deterministic sorted output. Imports only `./types`, `./topo-sort`, `./version`, `./spacing`.
- `src/lib/graph/layout/index.ts` - public API barrel re-exporting `layout`, `LAYOUT_VERSION`, `LAYOUT_SPACING`, DTO types, and `LayoutCycleError` (classifier.ts import-then-export cycle-break shape).
- `src/lib/graph/layout/__tests__/engine.test.ts` - 13 tests: 5-fixture snapshot, determinism, LAYOUT-04/05/06/07, D-04, D-01.
- `src/lib/graph/layout/__tests__/__snapshots__/engine.test.ts.snap` - committed byte-identical lock across all five fixtures.

## Decisions Made
- **Root handling vs. `assert parentShas.length >= 1`:** git roots legitimately have zero parents (e.g. `c01` in every fixture). Asserting `>= 1` unconditionally would throw on roots and break the linear fixture. Implemented the assertion as a guard on the first-parent access path: `if (c.parentShas.length >= 1) { …index [0], iterate merge parents 1..N-1… } else { free the lane (root terminus) }`. This satisfies "never index past the array / never drop a parent" while treating roots correctly.
- **Rows assigned once across all components** (reversed topo emission order) rather than per-component, so orphan bands share the vertical row space while staying in disjoint lane columns — matches the Open-Question-3 lane-range-offset resolution and keeps rows append-stable.
- **Frozen applied as a final override authority:** frozen commits get their exact laneIdx/row; edges are remapped from the final lane map. When `frozen` is undefined the remap is the identity, so the committed non-frozen snapshots are unaffected.

## Deviations from Plan
None - plan executed exactly as written. (The root-handling interpretation above is a clarification of the plan's assertion wording, not a change in behavior — all fixtures and acceptance greps pass as specified.)

## Issues Encountered
None. All fixtures hand-traced before implementation matched the generated snapshot exactly on first run.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- The engine's `(input, frozen?)` signature is the stable seam plan 04's `persist.ts` uses for lock-and-append; no signature change needed there.
- `index.ts` is ready for plan 04 to add `persist.ts` to the barrel (the only layout file permitted to import Prisma).
- Full suite green at 338/338 (up from 323); `tsc --noEmit` clean; `eslint src/lib/graph/layout` exit 0; no-framework guard covers engine.ts + index.ts automatically.

## Self-Check: PASSED

---
*Phase: 23-gitgowen-layout-engine*
*Completed: 2026-07-09*
