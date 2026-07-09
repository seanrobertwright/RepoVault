---
phase: 23-gitgowen-layout-engine
verified: 2026-07-09T13:20:00Z
status: passed
score: 9/9 must-haves verified
behavior_unverified: 0
overrides_applied: 0
re_verification:
  previous_status: gaps_found
  previous_score: 8/9
  gaps_closed:
    - "After resync, first-parent-preserving lane positions survive without visual reshuffle — new commits never claim a lane occupied by a frozen/active branch (LAYOUT-04/08, D-01, roadmap Success Criterion 5, phase Goal)"
  gaps_remaining: []
  regressions: []
human_verification: []
---

# Phase 23: GitGowen Layout Engine Verification Report

**Phase Goal:** A pure, deterministic layout engine computes stable lane assignments for the commit graph, preserving frozen positions across resyncs (append-only stability), with persistence via CommitLayout.
**Verified:** 2026-07-09T13:20:00Z
**Status:** passed
**Re-verification:** Yes — after gap closure (Plan 23-05)

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Layout output is byte-identical for identical input, across all 5 fixtures (LAYOUT-02, roadmap SC1) | VERIFIED | `npx vitest run src/lib/graph/layout` → 35/35 pass (31 pre-existing + 4 new frozen-lanes cases), including the 5-fixture `toMatchSnapshot()` suite; `git diff --exit-code -- src/lib/graph/layout/__tests__/__snapshots__/engine.test.ts.snap` clean (exit 0) — committed snapshot byte-identical, confirming the gap-closure fix is a strict no-op on the frozen-empty path |
| 2 | Linear repo renders as single first-parent lane; branch merges close their lane, which is reused, keeping width minimal (LAYOUT-04/05, roadmap SC2) | VERIFIED | `engine.test.ts` LAYOUT-04/05 cases pass; direct read of `engine.ts` Step C confirms unfrozen packing logic (allocLane lowest-index-free, lane-closing on merge) is unchanged for the no-frozen path |
| 3 | Octopus 3-parent merge lays out without crashing; orphan fixture produces disjoint weakly-connected lane bands (LAYOUT-06/07, roadmap SC3) | VERIFIED | `engine.test.ts` octopus + orphan cases pass; union-find WCC banding (Step B) untouched by the gap-closure diff |
| 4 | Layout module imports zero Pixi/React — enforced by ESLint + import-graph test (LAYOUT-01, roadmap SC4) | VERIFIED | `npx eslint src/lib/graph/layout` exit 0; `no-framework.test.ts` (7/7) passes; `engine.ts` gap-closure diff adds no new imports (only an internal `RESERVED` symbol sentinel and helper logic) |
| 5 | **After resync, previously laid-out commits keep byte-identical x/y/laneIdx AND new commits continue their first parent's lane / never claim a lane already occupied by a frozen/active branch** (LAYOUT-04/08, D-01, roadmap SC5 + phase Goal) — **the previously FAILED truth** | **VERIFIED** | Re-ran the exact original repro (trunk c1←c2←c3 + feature s1 off c2 dated newer than c3, then append t4 parent c3) via a standalone, independently-authored probe (not the phase's own `engine.frozen-lanes.test.ts`), executed, observed, and deleted: **before fix** `t4` landed at lane 0 (colliding with s1's frozen lane); **current code** produces `First layout lanes: {c1:0,c2:0,c3:1,s1:0}` → `Second layout lanes: {c1:0,c2:0,c3:1,s1:0,t4:1}` — `t4` now takes lane 1 (c3's frozen lane), never lane 0 (s1's frozen lane). Also confirmed via the phase's own `engine.frozen-lanes.test.ts` Case A/B/C/D (4/4 pass): frozen byte-stability, first-parent-frozen continuation with fromLane===toLane, no width inflation (laneCount stays 2), determinism under the frozen constraint, and frozen-empty no-op |
| 6 | Framework-free DTO contract (LayoutCommit/LayoutInput/Position/Edge/LayoutResult, LayoutCycleError) + LAYOUT_VERSION=1 + LAYOUT_SPACING leaves exist and are framework-free (LAYOUT-01) | VERIFIED | Unchanged by gap-closure diff; `npx tsc --noEmit` clean |
| 7 | Five LAYOUT-09 fixtures exist and are structurally valid | VERIFIED | Unchanged by gap-closure diff; fixtures untouched |
| 8 | `topoSort` is a deterministic, iterative Kahn walk with tiebreak, boundary-skip, and cycle guard (LAYOUT-03) | VERIFIED | Unchanged by gap-closure diff; `topo-sort.test.ts` (7/7) passes |
| 9 | `computeAndPersistLayout` reads repo-scoped commits/parents/refs, upserts `CommitLayout` stamping `LAYOUT_VERSION`, recomputes stale-version rows, all repoId-scoped (LAYOUT-08) | VERIFIED | `persist.ts` unchanged by gap-closure diff (only `engine.ts` and a new test file were modified — confirmed via `git log` showing commits cfe109f/00b5606 touch only those two files); `persist.test.ts` (4/4 real-DB tests) passes with no regression |

**Score:** 9/9 truths verified (0 failed, 0 behavior-unverified)

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src/lib/graph/layout/engine.ts` | Active-lanes packer `layout()`, now frozen-aware in Step C | VERIFIED | Direct read confirms: reserved-lane set built from `frozen.values()` only (never `input.commits`), `RESERVED` sentinel pre-reserves frozen lanes before packing, frozen commits are force-placed at their exact laneIdx, unfrozen commits whose first parent is frozen continue that parent's lane (gated on the parent still holding the RESERVED slot). `frozenActive` guard makes the entire change a no-op when `frozen` is undefined/empty. No new imports (`@/lib/prisma`, `react`, `pixi.js` absent) |
| `src/lib/graph/layout/__tests__/engine.frozen-lanes.test.ts` | New regression suite locking the collision-avoidance + continuation fix | VERIFIED | 4/4 tests pass (Case A: verifier's exact repro; Case B: linear first-parent-frozen continuation; Case C: determinism under frozen constraint; Case D: frozen-empty no-op). File matches plan's acceptance criteria exactly: `// @vitest-environment node` header present, no `toMatchSnapshot()` call, asserts all required invariants including the s1/c3 lane-collision precondition |
| `src/lib/graph/layout/index.ts` | Public barrel — unchanged | VERIFIED | `git log` confirms last touched in 23-04 (9892fb0), not touched by 23-05's commits (cfe109f, 00b5606); `layout()` exported signature `(input, frozen?)` unchanged |
| `src/lib/graph/layout/__tests__/__snapshots__/engine.test.ts.snap` | Committed snapshot — byte-identical | VERIFIED | `git diff --exit-code` clean; confirms the frozen-empty path produces identical output to pre-fix code |
| `prisma/schema.prisma` | Unchanged (no schema/migration needed for this fix) | VERIFIED | Not touched by 23-05 commits |

### Key Link Verification

| From | To | Via | Status | Details |
|------|-----|-----|--------|---------|
| `engine.ts` `layout()` Step C | `frozen` map | Reserved-lane set (`reservedLanes`) built from `frozen.values()` laneIdx before per-component packing begins | **WIRED — FIXED** | The gap: previously the frozen map was only consulted post-hoc (final `laneOf` override). Now it is consulted DURING packing — pre-reservation, forced placement, and first-parent continuation all read `frozen` before `allocLane` runs. Confirmed by direct read and by the independent probe reproducing the original collision scenario with the corrected outcome |
| `persist.ts` `computeAndPersistLayout` | `engine.ts` `layout()` | `layout(input, frozen)` call (persist.ts unchanged) | WIRED | Confirmed unchanged; the fix is entirely internal to `engine.ts`'s consumption of the `frozen` argument it already received |
| `persist.ts` `readFrozenPositions` (excludes unreachable commits) | `engine.ts` reserved-lane set | Reservation derives strictly from `frozen.values()`, never from `input.commits` reachability | **WIRED — D-01 reclaim preserved** | Confirmed by direct code read (`if (frozenActive) for (const v of frozen!.values()) reservedLanes.add(v.laneIdx)` — no `input.commits` reference in the reservation path) and by the full `persist.test.ts` suite (4/4) passing with no regression to the reclaim-of-unreachable-lanes scenario |
| `index.ts` barrel | Phase 24's future `useGraphLayout` hook | `export { layout, LAYOUT_SPACING, ... }` | PARTIAL (pre-existing, non-blocking) | Unchanged from original verification: `index.ts` still re-exports Prisma-backed `computeAndPersistLayout` alongside pure exports (WR-01). Out of scope for this gap-closure plan (explicitly: "index.ts is NOT modified"); carried forward as a non-blocking warning for Phase 24 triage |

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
|----------|---------------|--------|---------------------|--------|
| `engine.ts layout()` | `positions`, `edges`, reserved-lane set | Derived from `topoSort` + union-find + frozen-aware lane packer over `input.commits` and `frozen` | Yes — computed, not hardcoded; reservation set computed fresh from `frozen.values()` on every call | FLOWING — and the Truth 5 correctness defect previously noted here is now closed |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Layout engine + all 5 test suites pass | `npx vitest run src/lib/graph/layout` | 5 files, 35/35 tests pass | PASS |
| ESLint zero-framework guard | `npx eslint src/lib/graph/layout` | exit 0 | PASS |
| TypeScript clean | `npx tsc --noEmit` | no errors | PASS |
| Committed snapshot unchanged | `git diff --exit-code -- src/lib/graph/layout/__tests__/__snapshots__/engine.test.ts.snap` | exit 0, no diff | PASS |
| Full workspace regression | `npx vitest run` (run once) | 68 files, 346/346 pass (was 342 pre-gap-closure + 4 new frozen-lanes cases = 346, exact match) | PASS |
| **Independent re-verification probe** (re-reproduces the original CR-01 scenario, authored fresh for this re-verification, distinct from the phase's own `engine.frozen-lanes.test.ts`) | Standalone Vitest test built from 23-VERIFICATION.md's original repro (trunk c1←c2←c3 + feature s1 off c2, append trunk commit t4), run via `npx vitest run`, then deleted | `First layout lanes: {c1:0,c2:0,c3:1,s1:0}` → `Second layout lanes: {c1:0,c2:0,c3:1,s1:0,t4:1}` — `t4` (first parent c3, frozen lane 1) now correctly lands on lane 1, NOT lane 0 (s1's frozen lane) | **PASS — confirms Truth 5's gap is closed, independently of the phase's own test suite** |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|--------------|-------------|--------------|--------|----------|
| LAYOUT-01 | 23-01, 23-03 | Pure-TS layout module, zero Pixi/React imports | SATISFIED | Unchanged; still framework-free per lint/test/grep |
| LAYOUT-02 | 23-03 | Byte-identical output for identical input | SATISFIED | Snapshot + determinism tests pass; frozen-empty no-op explicitly re-proven by Case D |
| LAYOUT-03 | 23-02 | Topological order with tiebreak | SATISFIED | Unchanged; `topo-sort.ts` + 7 tests pass |
| LAYOUT-04 | 23-03, 23-05 | First parent shares child's lane "whenever possible" | **SATISFIED (was PARTIALLY BLOCKED)** | Now holds across resync: frozen-aware packing pre-reserves frozen lanes and continues a frozen first parent's lane; the previously-collision-prone scenario (active branch in a lower lane than trunk) is closed and locked by regression tests plus the independent re-verification probe |
| LAYOUT-05 | 23-03 | Closed lanes reused to minimize width | SATISFIED | Unchanged; Case A/B assert no width inflation (laneCount stays 2) even with frozen reservations active |
| LAYOUT-06 | 23-03 | Octopus merges layout without crashing | SATISFIED | Unchanged |
| LAYOUT-07 | 23-03 | Orphan branches render as separate weakly-connected bands | SATISFIED | Unchanged |
| LAYOUT-08 | 23-04, 23-05 | Persist to CommitLayout; resync preserves existing positions where possible | **SATISFIED (was PARTIALLY BLOCKED)** | Existing/frozen positions preserved byte-for-byte (unchanged, re-verified); new commits are now correctly integrated relative to frozen lanes — the primary value proposition of "resync preserves ... where possible" now holds for both the row AND lane dimensions |
| LAYOUT-09 | 23-01, 23-03 | Vitest fixtures: linear, single-merge, octopus, orphan, force-pushed | SATISFIED | Unchanged; all 5 present and structurally valid |

All LAYOUT-01..09 requirement IDs are accounted for in REQUIREMENTS.md (all marked `[x]` complete, Phase 23) and cross-referenced against plan frontmatter (`23-01`: LAYOUT-01, LAYOUT-09; `23-02`: LAYOUT-03; `23-03`: LAYOUT-01, LAYOUT-02, LAYOUT-04, LAYOUT-05, LAYOUT-06, LAYOUT-07, LAYOUT-09; `23-04`: LAYOUT-08; `23-05` gap-closure: LAYOUT-04, LAYOUT-08). No orphaned requirements.

### Anti-Patterns Found

| File | Line(s) | Pattern | Severity | Impact |
|------|---------|---------|----------|--------|
| `src/lib/graph/layout/index.ts` | 21 | Barrel re-exports Prisma-backed `computeAndPersistLayout` alongside pure exports | ⚠️ Warning (pre-existing, out of scope for this gap-closure plan) | Any client-side `import ... from "@/lib/graph/layout"` transitively pulls in `@/lib/prisma`; carried forward for Phase 24 triage per the plan's explicit "index.ts is NOT modified" scope boundary |
| `src/lib/graph/layout/persist.ts` + `engine.ts` | persist.ts:125-133 | Unreachable commits are dropped from the frozen map every run, so their `row` is recomputed on a no-op resync | ⚠️ Warning (pre-existing, unrelated to Truth 5) | `computeAndPersistLayout` is not fully idempotent for repos with force-pushed-away history; not part of this gap-closure's scope |
| `eslint.config.mjs`, `no-framework.test.ts` | — | Neither guard restricts Prisma imports in non-`persist.ts` layout files, nor matches `.tsx` | ⚠️ Warning (pre-existing) | No functional regression from the gap-closure diff; still an unenforced invariant |

No unresolved `TBD`/`FIXME`/`XXX` debt markers found in `engine.ts` or `engine.frozen-lanes.test.ts` (grep clean). No new blocker-severity anti-patterns introduced by the gap-closure diff.

### Human Verification Required

None. The fix is fully deterministic, code-level, and verified by (1) the phase's own regression suite, (2) a fresh independently-authored probe reproducing the exact original repro, (3) full-suite regression (346/346), (4) snapshot byte-identity, and (5) direct code reading of the corrected Step C logic.

### Gaps Summary

**No gaps remain.** The single blocking gap from the initial verification (Truth 5 — frozen-unaware Step C lane packing allowing new commits to collide into a frozen/active branch's lane, and failing to continue a frozen first parent's lane) has been closed by gap-closure plan 23-05.

**Verification method for this re-verification:**
1. Read the gap-closure plan (23-05-PLAN.md) and summary (23-05-SUMMARY.md) to understand the claimed fix.
2. Read `engine.ts` end-to-end and confirmed the algorithmic change matches the plan's spec: a `RESERVED` sentinel pre-reserves frozen lanes in each component's local `lanes` array before packing; frozen commits are force-placed at their exact laneIdx; an unfrozen commit whose first parent is frozen continues that parent's lane when the parent's slot still holds `RESERVED`; the reserved-lane set is built strictly from `frozen.values()` (never `input.commits`), which is what preserves D-01 lane reclaim.
3. Ran the phase's own new regression suite (`engine.frozen-lanes.test.ts`, 4/4 pass) covering the exact verifier repro, first-parent continuation, determinism, and frozen-empty no-op.
4. **Independently** wrote, ran, and deleted a fresh standalone probe reproducing the original verification's exact repro scenario (not reusing the phase's own test file), and observed the corrected runtime output directly: `t4` now lands on lane 1 (continuing frozen parent c3's lane) instead of lane 0 (colliding with frozen branch s1's lane) — the precise defect originally identified.
5. Re-ran all previously-passed truths for regressions: `npx vitest run src/lib/graph/layout` (35/35), `npx vitest run` full workspace (346/346, exactly 342 + 4 new as the plan predicted), `npx tsc --noEmit` (clean), `npx eslint src/lib/graph/layout` (exit 0), and `git diff --exit-code` on the committed snapshot (clean — confirms the frozen-empty path is unaffected).
6. Confirmed scope discipline: `git log` shows the gap-closure commits (cfe109f, 00b5606) touch only `engine.ts` and the new test file — `index.ts`, `types.ts`, `persist.ts`, and `prisma/schema.prisma` are untouched, so no new regressions could have been introduced outside the intended fix surface.

**Non-blocking items carried forward** (unchanged from the original verification, explicitly out of scope for this gap-closure plan): the public barrel (`index.ts`) still re-exports the Prisma-backed `computeAndPersistLayout`; unreachable commits are still excluded from the frozen map causing non-idempotent row recomputation for force-pushed-away history; the "persist.ts is the only Prisma-importing layout file" invariant still has no ESLint/test enforcement. None of these block Phase 23's core deliverable; they should be triaged before or during Phase 24 as previously noted.

---

_Verified: 2026-07-09T13:20:00Z_
_Verifier: Claude (gsd-verifier)_
