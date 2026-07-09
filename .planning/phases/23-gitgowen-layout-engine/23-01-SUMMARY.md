---
phase: 23-gitgowen-layout-engine
plan: 01
subsystem: infra
tags: [layout-engine, dto, eslint, vitest, fixtures, framework-free]

# Dependency graph
requires:
  - phase: 16-graph-foundation
    provides: framework-free DTO home pattern (src/lib/graph/types.ts) + custom error-class convention
  - phase: 21-classifier-cost
    provides: leaf version-const staleness pattern (src/lib/graph/classifier/version.ts)
provides:
  - LayoutCommit/LayoutInput/Position/Edge/LayoutResult DTO contract (types.ts)
  - LayoutCycleError error class for the plan-02 topo-sort cycle guard
  - LAYOUT_VERSION=1 leaf for lock-and-append staleness (D-03)
  - LAYOUT_SPACING advisory grid-to-pixel constant for Phase 24 (D-02/D-02a)
  - ESLint scoped no-restricted-imports guard forbidding Pixi/React under layout/** (LAYOUT-01)
  - no-framework.test.ts static import-graph guard auto-covering future layout files
  - five LAYOUT-09 fixtures (linear, single-merge, octopus, orphan, force-pushed)
affects: [23-02-topo-sort, 23-03-engine, 23-04-persist, phase-24-renderer]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Framework-free leaf module (header comment + zero imports) mirrored from graph/types.ts"
    - "Dependency-free version-const leaf for schema staleness (mirrored from classifier/version.ts)"
    - "ESLint no-restricted-imports scoped override + redundant static import-graph test"
    - "Serialized LayoutInput JSON fixtures with short deterministic SHAs"

key-files:
  created:
    - src/lib/graph/layout/types.ts
    - src/lib/graph/layout/spacing.ts
    - src/lib/graph/layout/version.ts
    - src/lib/graph/layout/__tests__/no-framework.test.ts
    - src/__tests__/fixtures/layout/linear.json
    - src/__tests__/fixtures/layout/single-merge.json
    - src/__tests__/fixtures/layout/octopus.json
    - src/__tests__/fixtures/layout/orphan.json
    - src/__tests__/fixtures/layout/force-pushed.json
  modified:
    - eslint.config.mjs

key-decisions:
  - "LayoutCycleError takes an optional message with a sensible default so plan-02 can throw it bare or annotated"
  - "no-framework.test.ts uses it.each over dynamically-enumerated sources so plans 02-04 are auto-covered with zero edits"
  - "single-merge.json intentionally gives c03 and s01 an identical committerDate to exercise the sha-ASC topo tiebreak"

patterns-established:
  - "Framework-free layout leaf: header comment 'Keep this file framework-free' + zero imports"
  - "Redundant lint+test enforcement pair: declarative ESLint rule backed by a static assertion test that cannot be silently disabled"

requirements-completed: [LAYOUT-01, LAYOUT-09]

coverage:
  - id: D1
    description: "Framework-free DTO contract (LayoutCommit/LayoutInput/Position/Edge/LayoutResult) + LayoutCycleError in types.ts"
    requirement: "LAYOUT-01"
    verification:
      - kind: automated
        ref: "npx tsc --noEmit — no error in src/lib/graph/layout/{types,spacing,version}.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "LAYOUT_VERSION=1 leaf and LAYOUT_SPACING advisory-constant leaf, both framework-free"
    requirement: "LAYOUT-01"
    verification:
      - kind: automated
        ref: "grep -nE 'prisma|from \"react|pixi' on the three leaves returns no matches"
        status: pass
    human_judgment: false
  - id: D3
    description: "ESLint scoped no-restricted-imports guard forbids Pixi/React under layout/** (persist.ts excepted)"
    requirement: "LAYOUT-01"
    verification:
      - kind: automated
        ref: "npx eslint src/lib/graph/layout exits 0"
        status: pass
    human_judgment: false
  - id: D4
    description: "Redundant static import-graph guard test that dynamically enumerates layout sources"
    requirement: "LAYOUT-01"
    verification:
      - kind: unit
        ref: "src/lib/graph/layout/__tests__/no-framework.test.ts (4 tests)"
        status: pass
    human_judgment: false
  - id: D5
    description: "Five LAYOUT-09 fixtures (linear, single-merge, octopus 3-parent, orphan 2 WCCs, force-pushed >=2 unreachable)"
    requirement: "LAYOUT-09"
    verification:
      - kind: unit
        ref: "node fixture-integrity check (5 valid LayoutInput, octopus 3-parent, force-pushed >=2 unreachable, one default branch each)"
        status: pass
    human_judgment: false

# Metrics
duration: 5min
completed: 2026-07-09
status: complete
---

# Phase 23 Plan 01: Layout Engine Foundation Summary

**Framework-free layout DTO contract (LayoutCommit/Position/Edge/LayoutResult + LayoutCycleError), LAYOUT_VERSION/LAYOUT_SPACING leaves, an ESLint+test zero-Pixi/React guard, and five LAYOUT-09 fixtures that every downstream plan consumes.**

## Performance

- **Duration:** ~5 min
- **Started:** 2026-07-09T14:02:34Z
- **Completed:** 2026-07-09T14:07:00Z
- **Tasks:** 3
- **Files modified:** 10 (9 created, 1 modified)

## Accomplishments
- Locked the shared layout DTO contract and LayoutCycleError so plans 02-04 build against a stable, framework-free target
- Established the LAYOUT_VERSION=1 (D-03) and LAYOUT_SPACING (D-02/D-02a) leaf constants
- Enforced the LAYOUT-01 zero-Pixi/React rule two ways: a scoped ESLint override plus a redundant static import-graph test that auto-covers future layout files
- Authored the five LAYOUT-09 fixtures driving every LAYOUT-02..07 assertion in later plans

## Task Commits

Each task was committed atomically:

1. **Task 1: Framework-free leaf modules — types, spacing, version** - `00386fa` (feat)
2. **Task 2: ESLint zero-framework guard + import-graph assertion test** - `f9421c6` (feat)
3. **Task 3: Five LAYOUT-09 Vitest fixtures** - `96eb8e5` (test)

## Files Created/Modified
- `src/lib/graph/layout/types.ts` - DTO contract (LayoutCommit, LayoutInput, Position, Edge, LayoutResult) + LayoutCycleError
- `src/lib/graph/layout/version.ts` - LAYOUT_VERSION=1 staleness leaf
- `src/lib/graph/layout/spacing.ts` - LAYOUT_SPACING advisory grid-to-pixel hints
- `src/lib/graph/layout/__tests__/no-framework.test.ts` - static import-graph guard
- `eslint.config.mjs` - scoped no-restricted-imports override for layout/**
- `src/__tests__/fixtures/layout/{linear,single-merge,octopus,orphan,force-pushed}.json` - five LayoutInput fixtures

## Decisions Made
- LayoutCycleError constructor takes an optional message with a default, so plan-02 can throw it bare or with context.
- no-framework.test.ts enumerates sources dynamically (it.each) rather than a hardcoded list, so plans 02-04 are covered automatically.
- single-merge.json gives c03 and s01 an identical committerDate to force the sha-ASC topo tiebreak downstream tests need.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None. Full suite is 315/315 green (baseline 290 + this plan's additions and prior phases' tests); no regressions.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- The DTO contract, constants, lint guard, and fixtures are all in place for plan 02 (topo-sort.ts), which will import types.ts and throw LayoutCycleError, and run against these fixtures.
- No blockers.

## Self-Check: PASSED

All 10 files verified present on disk; all 3 task commits (00386fa, f9421c6, 96eb8e5) verified in git log.

---
*Phase: 23-gitgowen-layout-engine*
*Completed: 2026-07-09*
