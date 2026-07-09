---
phase: 23-gitgowen-layout-engine
plan: 02
subsystem: graph-layout
tags: [topological-sort, kahn, determinism, dag, layout-engine, vitest]

# Dependency graph
requires:
  - phase: 23-gitgowen-layout-engine (plan 01)
    provides: LayoutCommit / LayoutCycleError DTOs (types.ts), layout fixtures, ESLint zero-framework guard, no-framework.test.ts
provides:
  - topoSort(commits) — deterministic Kahn topological sort with (committerDate DESC, sha ASC) tiebreak
  - Byte-identical ordering foundation the lane packer (plan 03) walks
  - Cycle/unreachable-subset guard (LayoutCycleError) and 2000-chain iterative safety
affects: [23-03 lane packer, 23-04 persist, LAYOUT-02 snapshot locking]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Kahn's algorithm over a reverse (child->parent) walk with an explicit comparator ready set"
    - "committerDate used only as a tiebreak, never as the primary ordering key"
    - "out-of-set parent SHAs treated as boundaries (bySha.has guard), not errors"

key-files:
  created:
    - src/lib/graph/layout/topo-sort.ts
    - src/lib/graph/layout/__tests__/topo-sort.test.ts
  modified: []

key-decisions:
  - "Reused the plan-01 LayoutCycleError default convention but pass a (M/N) count message for diagnosability"
  - "Kept a plain array + re-sort ready set rather than a binary heap — correctness-sufficient at the 2000-commit window per RESEARCH note"
  - "Imported LayoutCommit as a type-only import and LayoutCycleError as a value import to satisfy the framework-free module boundary"

patterns-established:
  - "Pattern 1: Deterministic topological sort — ready-set comparator (committerDate DESC, sha ASC), iterative queue, boundary-skip, cycle guard"

requirements-completed: [LAYOUT-03]

coverage:
  - id: D1
    description: "topoSort returns every in-set commit exactly once in a valid topological order (child before its in-set parents) with the (committerDate DESC, sha ASC) ready-set tiebreak"
    requirement: LAYOUT-03
    verification:
      - kind: unit
        ref: "src/lib/graph/layout/__tests__/topo-sort.test.ts#(1) linear.json ... each child before its parent"
        status: pass
      - kind: unit
        ref: "src/lib/graph/layout/__tests__/topo-sort.test.ts#(3) sha-ASC tiebreak"
        status: pass
    human_judgment: false
  - id: D2
    description: "committerDate is only a tiebreak, not the ordering — a child with an OLDER committerDate than its parents still precedes them (Pitfall 1 lock)"
    requirement: LAYOUT-03
    verification:
      - kind: unit
        ref: "src/lib/graph/layout/__tests__/topo-sort.test.ts#(2) Pitfall 1 lock"
        status: pass
    human_judgment: false
  - id: D3
    description: "Boundary tolerance, cycle guard, and iterative safety — out-of-set parents skipped, LayoutCycleError on cycle, 2000-chain no RangeError"
    requirement: LAYOUT-03
    verification:
      - kind: unit
        ref: "src/lib/graph/layout/__tests__/topo-sort.test.ts#(4) boundary tolerance / (5) cycle guard / (6) iterative safety"
        status: pass
    human_judgment: false

# Metrics
duration: 3min
completed: 2026-07-09
status: complete
---

# Phase 23 Plan 02: Deterministic Topological Sort Summary

**A Kahn's-algorithm topoSort whose ready set is ordered by (committerDate DESC, sha ASC), skipping out-of-window parents as boundaries and throwing LayoutCycleError on a cycle — the byte-identical ordering foundation the lane packer builds on.**

## Performance

- **Duration:** ~3 min
- **Started:** 2026-07-09T14:10:36Z
- **Completed:** 2026-07-09T14:13:37Z
- **Tasks:** 2 completed
- **Files modified:** 2 created

## Accomplishments
- Implemented `topoSort(commits: LayoutCommit[]): LayoutCommit[]` — an iterative (queue-based) Kahn walk newest→oldest, importing only `./types` (respects the plan-01 zero-framework ESLint guard).
- Locked the LAYOUT-03 correctness contract with 7 unit tests: topological validity on the linear + octopus fixtures, the date-vs-topological distinction (Pitfall 1), the sha-ASC tiebreak, boundary tolerance for out-of-set parents, the cycle guard, and 2000-chain iterative safety.
- Full suite held green at 323/323 (up from Wave 1's 315 — 7 new topo-sort cases + 1 auto-covered no-framework case for the new source file).

## Task Commits

Each task was committed atomically:

1. **Task 1: Deterministic Kahn topological sort** - `a71f4ad` (feat)
2. **Task 2: topo-sort unit test** - `3431b22` (test)

_Note: this plan carried `tdd="true"` on Task 1 but the planner deliberately split the implementation (Task 1) and its test (Task 2) into separate tasks, so the RED/GREEN cycle spans the two commits rather than living inside one._

## Files Created/Modified
- `src/lib/graph/layout/topo-sort.ts` - Exports `topoSort`; builds a `bySha` map + `remainingChildren` indegree map, seeds the ready set with tips, re-sorts by the `(committerDate DESC, sha ASC)` comparator each step, decrements parent indegrees (skipping out-of-set SHAs), and throws `LayoutCycleError` when emitted count !== input count.
- `src/lib/graph/layout/__tests__/topo-sort.test.ts` - `@vitest-environment node` test loading the `linear`/`octopus` fixtures via `readFileSync`/`join`, plus inline cases for merge/tiebreak/boundary/cycle/2000-chain edge cases.

## Decisions Made
- Passed a `(M/N)` count into the `LayoutCycleError` message for diagnosability rather than relying on its default string.
- Kept a plain array + per-step re-sort for the ready set (not a binary heap) — RESEARCH confirms this is correctness-sufficient at the 2000-commit window; a heap remains an optional future optimization.
- Used a type-only import for `LayoutCommit` and a value import for `LayoutCycleError` to keep the module framework-free and the import surface minimal.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None. The plan-01 fixtures, types, and ESLint guard were in place exactly as the notes described; tsc, eslint, the targeted test, the no-framework guard, and the full suite all passed on first run.

## Threat Model Verification
T-23-01 (Tampering/DoS on topo-sort.ts) is fully mitigated and asserted: the cycle guard throws `LayoutCycleError` (test 5), the iterative queue avoids stack overflow on a 2000-chain (test 6), and out-of-set parent SHAs are skipped as boundaries rather than erroring (test 4). T-23-SC holds — zero packages installed this phase.

## Known Stubs
None. `topo-sort.ts` is a complete, pure algorithm with no placeholder values, empty returns, or unwired data sources.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- `topoSort` is the deterministic entry point plan 03's lane packer consumes — a valid topological order is now guaranteed, so lane assignment can walk newest→oldest without routing edges backward.
- The `(committerDate DESC, sha ASC)` tiebreak is the single source of byte-identical ordering that LAYOUT-02's snapshot will lock.
- No blockers.

## Self-Check: PASSED

All created files exist on disk; both task commits (`a71f4ad`, `3431b22`) are present in git history.

---
*Phase: 23-gitgowen-layout-engine*
*Completed: 2026-07-09*
