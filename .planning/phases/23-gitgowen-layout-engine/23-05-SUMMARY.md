---
phase: 23-gitgowen-layout-engine
plan: 05
subsystem: ui
tags: [layout, graph, commit-graph, lane-packing, determinism, gap-closure]

# Dependency graph
requires:
  - phase: 23-gitgowen-layout-engine
    provides: "pure layout() engine (plan 03) and the frozen lock-and-append seam + readFrozenPositions (plan 04)"
provides:
  - "Frozen-aware Step C lane packer: frozen lanes are pre-reserved, frozen commits are forced to their exact laneIdx, and an unfrozen commit whose first parent is frozen continues that parent's frozen lane"
  - "engine.frozen-lanes.test.ts regression suite locking the verifier's collision repro + first-parent-frozen continuation + determinism + frozen-empty no-op"
affects: [phase-24-rendering, resync, commit-graph-visualization]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Reserved-lane packing: derive a reserved absolute-lane set from the frozen map ONLY (never input.commits) so D-01 reclaim of lanes vacated by now-unreachable commits still holds"
    - "Symbol sentinel (RESERVED) in the lane column array distinguishes reserved-for-frozen from free (null) and continued (sha) without ever colliding with a real sha string"
    - "Strict frozen-empty no-op gate (frozenActive) keeps the committed snapshot byte-identical while layering resync-correctness on top"

key-files:
  created:
    - src/lib/graph/layout/__tests__/engine.frozen-lanes.test.ts
  modified:
    - src/lib/graph/layout/engine.ts

key-decisions:
  - "Reserved-lane set is built from frozen.values() laneIdx only — no input.commits reachability path — preserving D-01 lane reclaim end-to-end"
  - "First-parent-frozen continuation is gated on the parent's lane still holding the RESERVED sentinel (parent is the current top of its lane), so two divergent children never stack into one lane"
  - "allocLane gained an optional isReserved predicate; when omitted (frozen-empty path) it reduces to the original indexOf(null) behavior exactly, guaranteeing snapshot stability"

patterns-established:
  - "Pattern 1: Gate all frozen-aware behavior behind frozenActive so the first-layout path is a provable no-op"
  - "Pattern 2: Force + continuation resolve lanes BEFORE allocLane so the post-hoc laneOf frozen override becomes belt-and-suspenders, and unfrozen children's edges route from computed lanes"

requirements-completed: [LAYOUT-04, LAYOUT-08]

coverage:
  - id: D1
    description: "On resync, an appended trunk commit whose only parent is a frozen commit takes the frozen parent's laneIdx and never collides into a frozen branch pinned to a lower lane; first-parent edge is straight (fromLane === toLane); no width inflation (laneCount stays 2)"
    requirement: "LAYOUT-04"
    verification:
      - kind: unit
        ref: "src/lib/graph/layout/__tests__/engine.frozen-lanes.test.ts#Case A: appended trunk commit continues its frozen parent's lane, never the frozen branch's lane"
        status: pass
    human_judgment: false
  - id: D2
    description: "An unfrozen commit whose first parent is frozen continues the frozen tip's lane on a linear trunk with a straight first-parent edge"
    requirement: "LAYOUT-04"
    verification:
      - kind: unit
        ref: "src/lib/graph/layout/__tests__/engine.frozen-lanes.test.ts#Case B: an unfrozen commit whose first parent is frozen continues the frozen tip's lane (linear)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Every frozen commit keeps byte-identical laneIdx AND row after resync (lock-and-append preserved)"
    requirement: "LAYOUT-08"
    verification:
      - kind: unit
        ref: "src/lib/graph/layout/__tests__/engine.frozen-lanes.test.ts#Case A / Case B (frozen byte-stability asserts)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Frozen-empty / undefined path is a strict no-op: committed 5-fixture snapshot byte-identical, and layout(base) deep-equals layout(base, new Map())"
    requirement: "LAYOUT-08"
    verification:
      - kind: unit
        ref: "src/lib/graph/layout/__tests__/engine.test.ts (no -u, snapshot clean) + engine.frozen-lanes.test.ts#Case D"
        status: pass
    human_judgment: false
  - id: D5
    description: "Determinism holds under the frozen constraint (two identical layout(input, frozen) calls deep-equal)"
    requirement: "LAYOUT-08"
    verification:
      - kind: unit
        ref: "src/lib/graph/layout/__tests__/engine.frozen-lanes.test.ts#Case C: determinism holds under the frozen constraint"
        status: pass
    human_judgment: false

# Metrics
duration: 9min
completed: 2026-07-09
status: complete
---

# Phase 23 Plan 05: Frozen-Aware Lane Packing Summary

**Step C lane packer now consults the frozen map — pre-reserving frozen lanes, forcing frozen commits to their exact laneIdx, and continuing a frozen first parent's lane — so resync no longer packs a new commit into a lane occupied by a frozen/active branch (closes 23-VERIFICATION.md Truth 5 / CR-01).**

## Performance

- **Duration:** 9 min
- **Started:** 2026-07-09T16:59:08Z
- **Completed:** 2026-07-09T17:08:28Z
- **Tasks:** 2
- **Files modified:** 2 (1 modified, 1 created)

## Accomplishments
- Fed the `frozen` map into Step C's per-component packing loop so frozen lanes are pre-reserved and never handed to an unfrozen commit, frozen commits land on their exact frozen laneIdx, and an unfrozen commit whose first parent is frozen continues that parent's lane (fromLane === toLane trunk edge across the frozen boundary).
- Made `allocLane` reserved-lane aware (optional `isReserved` predicate) while keeping its frozen-empty behavior byte-identical to the original `indexOf(null)` — the committed 5-fixture snapshot is unchanged.
- Added `engine.frozen-lanes.test.ts` reproducing the verifier's exact repro (frozen feature branch pinned to a lower lane than trunk), plus first-parent-frozen continuation, determinism under the frozen constraint, and the frozen-empty no-op.
- Preserved D-01 lane reclaim by deriving the reserved-lane set from `frozen.values()` only — no `input.commits` reachability path.

## Task Commits

Each task was committed atomically:

1. **Task 1: Make engine.ts Step C lane packing frozen-aware** - `cfe109f` (fix)
2. **Task 2: Regression suite locking frozen-lane collision avoidance + first-parent-frozen continuation** - `00b5606` (test)

## Files Created/Modified
- `src/lib/graph/layout/engine.ts` - Step C packer is now frozen-aware: RESERVED sentinel + reserved-lane set, forced frozen placement, first-parent-frozen continuation, reserved-aware allocLane. Exported `layout(input, frozen?)` signature unchanged; index.ts/types.ts untouched.
- `src/lib/graph/layout/__tests__/engine.frozen-lanes.test.ts` - New regression suite (Cases A–D), `// @vitest-environment node`, no snapshot artifact.

## Decisions Made
- **Reserved set from frozen only.** The reserved absolute-lane set is built strictly from `frozen.values()` laneIdx, never inferred from `input.commits` reachability — this is what keeps D-01 lane reclaim working (a lane vacated by a now-unreachable commit is absent from `frozen`, so it stays allocatable).
- **RESERVED Symbol sentinel.** A `unique symbol` marks reserved-for-frozen lane slots so the existing `lanes[i] === c.sha` reservation checks stay correct and the continuation guard can distinguish "reserved, not yet continued" (RESERVED) from "already continued" (sha) from "free" (null).
- **Continuation gated on RESERVED slot.** First-parent-frozen continuation only fires when the frozen parent's lane still holds the RESERVED sentinel (parent is the top of its lane); a second divergent child falls through to reserved-aware allocation so two children never stack into one lane.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None. All verifications passed on first run: `tsc --noEmit` clean, `eslint src/lib/graph/layout` exit 0, `vitest run src/lib/graph/layout` 31/31, new suite 4/4, full workspace 346/346 (was 342 + 4 new), snapshot `git diff --exit-code` clean, index.ts + prisma/schema.prisma unchanged.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- The phase's headline promise — deterministic, first-parent-preserving lane positions that survive resync without visual reshuffle — now holds for the lane dimension. The blocking gap from 23-VERIFICATION.md (Truth 5 / CR-01) is closed and locked with a regression suite.
- Ready for re-verification of Phase 23 and downstream Phase 24 rendering.

## Self-Check: PASSED

- Files verified present: engine.ts, engine.frozen-lanes.test.ts, 23-05-SUMMARY.md
- Commits verified in git log: cfe109f (Task 1), 00b5606 (Task 2)

---
*Phase: 23-gitgowen-layout-engine*
*Completed: 2026-07-09*
