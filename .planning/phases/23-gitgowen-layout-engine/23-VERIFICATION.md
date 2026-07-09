---
phase: 23-gitgowen-layout-engine
verified: 2026-07-09T16:32:58Z
status: gaps_found
score: 8/9 must-haves verified
behavior_unverified: 0
overrides_applied: 0
gaps:
  - truth: "After resync, first-parent-preserving lane positions survive without visual reshuffle — new commits never claim a lane occupied by a frozen/active branch (LAYOUT-04/08, D-01, roadmap Success Criterion 5, phase Goal)"
    status: failed
    reason: "engine.ts Step C packs lanes per-component from scratch on every call with zero awareness of the `frozen` map. Only AFTER packing does layout() overwrite each individually-frozen commit's own laneIdx with its frozen value (lines 207-213) — it never reserves those lanes so the packer's allocLane/first-parent-continuation logic avoids handing them to a different, unfrozen commit. Independently reproduced with a standalone repro test (not part of the phase deliverable, deleted after use): repo with trunk c1<-c2<-c3 and feature branch s1 off c2 (s1 newer than c3) first lays out with s1=lane0, c3=lane1 (frozen). Resync adds trunk commit t4 (parent c3). The freshly recomputed layout puts t4 in lane 0 — s1's frozen lane — with its first-parent edge going fromLane 0 -> toLane 1 instead of continuing c3's frozen lane 1. This is not a rare edge case: it fires whenever an active feature branch was assigned a lower lane index than the trunk on a prior run, which is a routine outcome of the packer's lowest-index-free allocation rule. This directly contradicts Plan 03's own must_haves.truths wording: 'new commits are assigned rows continuing above the maximum frozen row and reuse lanes not occupied by a frozen/active branch (D-01)' — the code does the opposite for lanes (rows are handled correctly; lanes are not)."
      artifacts:
        - path: "src/lib/graph/layout/engine.ts"
          issue: "Step C (~lines 130-191) computes `computedLane` per component with no knowledge of `frozen`; the frozen override at lines 207-213 only rewrites the frozen commit's OWN laneIdx post-hoc — it does not reserve that lane against allocation to any other (new/unfrozen) commit walking the same component"
        - path: "src/lib/graph/layout/persist.ts"
          issue: "computeAndPersistLayout inherits the bug directly in production use; its own module doc (lines 15-17) states 'lanes of now-unreachable commits are NOT frozen, so they are reusable' — implying reachable/frozen lanes are NOT reusable — but the engine it calls does not enforce that for the lane dimension"
        - path: "src/lib/graph/layout/__tests__/engine.test.ts"
          issue: "The D-01 frozen test (lines 128-166) only exercises a single-lane linear fixture with no branch, so lane collision on resync is never exercised"
        - path: "src/lib/graph/layout/__tests__/persist.test.ts"
          issue: "The only branching scenario tested (b1 off c2) happens to keep the branch pinned to lane 1 and the trunk to lane 0 across both runs by coincidence (both computed and frozen agree), so the collision path is never exercised"
      missing:
        - "Feed the frozen map into Step C's per-component packing loop: pre-reserve every frozen lane so allocLane never hands it to an unfrozen commit, and force a commit's lane to its frozen value when placing it (not just when finalizing output)"
        - "When a new (unfrozen) commit's first parent is frozen, continue that parent's frozen lane rather than the packer's freshly computed lane"
        - "A regression test (engine.test.ts and/or persist.test.ts) that seeds a frozen feature branch in a LOWER lane index than the trunk, appends a new trunk-only commit, and asserts the new commit's laneIdx equals its frozen first parent's laneIdx — this is the exact scenario the current tests miss"
human_verification: []
---

# Phase 23: GitGowen Layout Engine Verification Report

**Phase Goal:** Given the commits, parents, and refs for any repo — including octopus merges and orphan branches — a pure-TS engine returns deterministic, first-parent-preserving lane positions that survive resync without visual reshuffle.
**Verified:** 2026-07-09T16:32:58Z
**Status:** gaps_found
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Layout output is byte-identical for identical input, across all 5 fixtures (LAYOUT-02, roadmap SC1) | VERIFIED | `npx vitest run src/lib/graph/layout/` → 31/31 pass, including 5-fixture `toMatchSnapshot()` + explicit deep-equal-on-second-call assertion in `engine.test.ts`; committed `__snapshots__/engine.test.ts.snap` exists and a second run needed no `-u` |
| 2 | Linear repo renders as single first-parent lane; branch merges close their lane, which is reused, keeping width minimal (LAYOUT-04/05, roadmap SC2) | VERIFIED | `engine.test.ts` "first-parent trunk (LAYOUT-04)" and "lane reuse keeps laneCount minimal (LAYOUT-05)" cases pass; independently traced linear.json (single lane 0) and single-merge.json (laneCount 2, side lane closed+reused) by hand against `engine.ts` Step C logic |
| 3 | Octopus 3-parent merge lays out (3 distinct edges/toLanes) without crashing; orphan fixture produces disjoint weakly-connected lane bands (LAYOUT-06/07, roadmap SC3) | VERIFIED | `engine.test.ts` octopus + orphan cases pass; union-find WCC banding (`engine.ts` Step B) and the `laneBase` offset per component confirmed by direct code read |
| 4 | Layout module imports zero Pixi/React — enforced by an ESLint rule and a redundant import-graph test (LAYOUT-01, roadmap SC4) | VERIFIED (enforcement has gaps — see WR-03 below) | `npx eslint src/lib/graph/layout` exit 0; `no-framework.test.ts` (7 cases) passes; `eslint.config.mjs:25-26` scopes `no-restricted-imports` to `src/lib/graph/layout/**/*.ts` excluding `persist.ts` |
| 5 | After resync, previously laid-out commits keep byte-identical x/y/laneIdx AND new commits continue their first parent's lane / never claim a lane already occupied by a frozen/active branch (LAYOUT-04/08, D-01, roadmap SC5 + phase Goal) | **FAILED** | See Gaps Summary below — independently reproduced, code-traced, and confirmed by a standalone repro test. `persist.test.ts`'s existing lock-and-append assertions only cover the "old positions unchanged" half of this truth; the "new commit doesn't steal a frozen branch's lane" half is broken and untested |
| 6 | Framework-free DTO contract (LayoutCommit/LayoutInput/Position/Edge/LayoutResult, LayoutCycleError) + LAYOUT_VERSION=1 + LAYOUT_SPACING leaves exist and are framework-free (LAYOUT-01) | VERIFIED | `types.ts`, `version.ts`, `spacing.ts` read directly — all exports present, header comments correct, zero imports; `npx tsc --noEmit` clean |
| 7 | Five LAYOUT-09 fixtures exist and are structurally valid (octopus has a 3-parent merge, orphan has 2 disjoint components, force-pushed has ≥2 unreachable) | VERIFIED | Fixture-integrity node script (from Plan 01's own verify block) re-run directly against the files on disk — passes |
| 8 | `topoSort` is a deterministic, iterative Kahn walk with (committerDate DESC, sha ASC) tiebreak, boundary-skip for out-of-set parents, and a cycle guard (LAYOUT-03) | VERIFIED | `topo-sort.ts` read directly — matches the plan's algorithm exactly; `topo-sort.test.ts` (7 cases, including 2000-chain and cycle guard) passes |
| 9 | `computeAndPersistLayout` reads repo-scoped commits/parents/refs, upserts `CommitLayout` stamping `LAYOUT_VERSION` explicitly, and recomputes stale-version rows, all repoId-scoped (LAYOUT-08, excluding the lock-and-append lane correctness covered by Truth 5) | VERIFIED | `persist.ts` read directly — every Prisma query includes `repoId`; raw `INSERT ... ON CONFLICT DO UPDATE` upsert with no `skipDuplicates`; `persist.test.ts` (4/4 real-DB tests) passes for version stamping, staleness recompute, and repoId scoping |

**Score:** 8/9 truths verified (1 failed — no behavior-unverified items)

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src/lib/graph/layout/types.ts` | DTO contract + LayoutCycleError | VERIFIED | All 5 interfaces + error class present, framework-free |
| `src/lib/graph/layout/spacing.ts` | LAYOUT_SPACING advisory constant | VERIFIED | Exact keys (laneWidth, rowHeight, nodeRadius, edgeStrokeWidth, laneGutter) |
| `src/lib/graph/layout/version.ts` | LAYOUT_VERSION=1 leaf | VERIFIED | Present, dependency-free |
| `src/lib/graph/layout/topo-sort.ts` | Deterministic Kahn sort | VERIFIED | Matches plan algorithm exactly |
| `src/lib/graph/layout/engine.ts` | Active-lanes packer `layout()` | VERIFIED (present + wired) but **logic gap** in frozen-lane collision avoidance (Truth 5) | Imports only `./types`, `./topo-sort`, `./version`, `./spacing`; deterministic output confirmed; frozen-vs-unfrozen collision confirmed by repro |
| `src/lib/graph/layout/index.ts` | Public barrel | VERIFIED (present + wired) with **WARNING** (WR-01) | Re-exports engine + DTOs + `computeAndPersistLayout`; the latter transitively pulls `@/lib/prisma` into any client-side barrel import — undermines the framework-free seam Phase 24 is meant to consume |
| `src/lib/graph/layout/persist.ts` | Prisma persistence adapter | VERIFIED | Sole Prisma-importing layout file, repoId-scoped throughout, no `skipDuplicates` |
| `src/lib/graph/layout/__tests__/no-framework.test.ts` | Import-graph static guard | VERIFIED (with WR-03 enforcement gaps) | 7/7 pass; does not restrict Prisma and misses `.tsx` files (not currently exploited, but a real gap) |
| `src/lib/graph/layout/__tests__/topo-sort.test.ts` | Unit tests | VERIFIED | 7/7 pass |
| `src/lib/graph/layout/__tests__/engine.test.ts` + `__snapshots__/engine.test.ts.snap` | Unit + snapshot suite | VERIFIED | 13/13 pass, committed snapshot stable across 2 runs |
| `src/lib/graph/layout/__tests__/persist.test.ts` | Real-DB resync test | VERIFIED (scope gap — WR-05) | 4/4 pass; does not cover the branching-lane-collision scenario, and one assertion is tautological (non-blocking) |
| `src/__tests__/fixtures/layout/{linear,single-merge,octopus,orphan,force-pushed}.json` | 5 LayoutInput fixtures | VERIFIED | All present, structurally valid, satisfy the octopus/orphan/force-pushed integrity checks |
| `eslint.config.mjs` | Scoped no-restricted-imports override | VERIFIED | Present at lines 24-44, exit 0 |

### Key Link Verification

| From | To | Via | Status | Details |
|------|-----|-----|--------|---------|
| `engine.ts` `layout()` | `topo-sort.ts` `topoSort()` | Step A calls `topoSort(input.commits)` | WIRED | Confirmed by direct read |
| `persist.ts` `computeAndPersistLayout` | `engine.ts` `layout()` | `layout(input, frozen)` call at persist.ts:184 | WIRED | Confirmed |
| `persist.ts` `readFrozenPositions` | `engine.ts` `layout()`'s `frozen` param | Frozen map built from fresh-reachable `CommitLayout` rows, passed into `layout()` | **WIRED BUT LOGICALLY BROKEN** | The map is correctly built and passed, and frozen commits DO keep byte-identical output (verified) — but the engine's internal packer does not consult this map while allocating lanes for OTHER (unfrozen) commits, so the "reuse lanes not occupied by a frozen/active branch" half of the contract is not honored (Truth 5 gap) |
| `index.ts` barrel | Phase 24's future `useGraphLayout` hook | `export { layout, LAYOUT_SPACING, ... } from "@/lib/graph/layout"` | **PARTIAL** | The barrel also re-exports `computeAndPersistLayout` (Prisma-backed) alongside the pure exports (WR-01) — any client import of the barrel transitively imports `@/lib/prisma`, which is exactly the framework-free seam the phase was built to guarantee |
| `types.ts` `Position.unreachable` | `engine.ts` output | Carried straight from `LayoutCommit.unreachable` (Step E) | WIRED | Confirmed by test (`unreachable pass-through (D-04)`) and direct code read |

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
|----------|---------------|--------|---------------------|--------|
| `persist.ts buildLayoutInput` | `commits`, `refs` | `prisma.commit/commitParent/branch/gitTag.findMany({ where: { repoId } })` | Yes — real Prisma queries, not static returns | FLOWING |
| `persist.ts readFrozenPositions` | `frozen` Map | `prisma.commitLayout.findMany({ where: { repoId }, ... commit: { select: { unreachable } } })` | Yes — real query with a relation join | FLOWING |
| `engine.ts layout()` | `positions`, `edges` | Derived from `topoSort` + union-find + lane packer over `input.commits` | Yes — computed, not hardcoded | FLOWING (but see Truth 5 for a correctness defect in the computation, not a data-flow defect) |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Layout engine + all 4 test suites pass | `npx vitest run src/lib/graph/layout/` | 4 files, 31/31 tests pass | PASS |
| ESLint zero-framework guard | `npx eslint src/lib/graph/layout` | exit 0 | PASS |
| TypeScript clean | `npx tsc --noEmit` (filtered to layout files) | no errors | PASS |
| Fixture integrity (Plan 01's own check) | node script re-run against fixtures on disk | "fixtures ok" | PASS |
| Full workspace regression | `npx vitest run` (run once) | 67 files, 342/342 pass — matches SUMMARY claim, no regressions | PASS |
| **CR-01 independent reproduction** (frozen-lane collision on resync) | Standalone Vitest test built from the review's exact scenario (trunk c1←c2←c3 + feature s1 off c2, then append trunk commit t4), run via `npx vitest run`, then deleted | `First layout lanes: {c1:0,c2:0,c3:1,s1:0}` → `Second layout lanes: {c1:0,c2:0,c3:1,s1:0,t4:0}` — new commit `t4` (first parent `c3`, frozen lane 1) is assigned lane 0, colliding with frozen branch `s1`'s lane | **FAIL — confirms Truth 5 is broken, not just theoretically but reproducibly** |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|--------------|-------------|--------------|--------|----------|
| LAYOUT-01 | 23-01, 23-03 | Pure-TS layout module, zero Pixi/React imports, `{commits,parents,refs}` → `{positions,edges,laneCount}` | SATISFIED | Types + engine + barrel all framework-free per lint/test/grep |
| LAYOUT-02 | 23-03 | Byte-identical output for identical input (Vitest snapshot) | SATISFIED | Snapshot + determinism test both pass |
| LAYOUT-03 | 23-02 | Topological order with (committerDate DESC, sha ASC) tiebreak | SATISFIED | `topo-sort.ts` + 7 tests |
| LAYOUT-04 | 23-03 | First parent shares child's lane "whenever possible" | **PARTIALLY BLOCKED** | Holds within a single `layout()` call (tested), but breaks across resync when a frozen branch occupies a lower lane than the trunk (Truth 5 / CR-01) — this is squarely inside "whenever possible" since the collision is avoidable by construction |
| LAYOUT-05 | 23-03 | Closed lanes reused to minimize width | SATISFIED | Single-merge test asserts laneCount stays at 2 |
| LAYOUT-06 | 23-03 | Octopus merges (>2 parents) layout without crashing | SATISFIED | 3-edge/3-toLane test passes |
| LAYOUT-07 | 23-03 | Orphan branches render as separate weakly-connected bands | SATISFIED | Disjoint lane-set test passes |
| LAYOUT-08 | 23-04 | Persist to CommitLayout; resync preserves existing positions where possible | **PARTIALLY BLOCKED** | Existing/frozen positions ARE preserved byte-for-byte (verified) — but new commits are not correctly integrated relative to frozen lanes (Truth 5 / CR-01), which is the primary value proposition of "resync preserves ... where possible" |
| LAYOUT-09 | 23-01, 23-03 | Vitest fixtures: linear, single-merge, octopus, orphan, force-pushed | SATISFIED | All 5 present and structurally valid |

No orphaned requirements — all LAYOUT-01..09 IDs from REQUIREMENTS.md are claimed across the 4 plans' frontmatter (`23-01`: LAYOUT-01, LAYOUT-09; `23-02`: LAYOUT-03; `23-03`: LAYOUT-01, LAYOUT-02, LAYOUT-04, LAYOUT-05, LAYOUT-06, LAYOUT-07, LAYOUT-09; `23-04`: LAYOUT-08).

### Anti-Patterns Found

All items below were independently confirmed by direct code reading during this verification (not merely copied from 23-REVIEW.md).

| File | Line(s) | Pattern | Severity | Impact |
|------|---------|---------|----------|--------|
| `src/lib/graph/layout/engine.ts` | 126-213 | Frozen map applied as a post-hoc per-commit override instead of being fed into the packer's lane-reservation logic | 🛑 Blocker | Root cause of Truth 5 / CR-01 — see Gaps Summary |
| `src/lib/graph/layout/index.ts` | 21 | Barrel re-exports Prisma-backed `computeAndPersistLayout` alongside pure exports | ⚠️ Warning | Any client-side `import ... from "@/lib/graph/layout"` (as Phase 24's hook is documented to do) transitively pulls in `@/lib/prisma` |
| `src/lib/graph/layout/persist.ts` + `engine.ts` (readFrozenPositions / row assignment) | persist.ts:125-133, engine.ts:197-205 | Unreachable commits are dropped from the frozen map every run, so their `row` is recomputed (and rewritten) even on a completely no-op resync | ⚠️ Warning | `computeAndPersistLayout` is not idempotent for repos containing unreachable (force-pushed-away) commits — their persisted row can drift on every call |
| `eslint.config.mjs:24-44`, `no-framework.test.ts` | — | Neither guard restricts `@prisma/client`/`@/lib/prisma` imports in non-`persist.ts` layout files; both guards only match `.ts`, not `.tsx` | ⚠️ Warning | The documented invariant "persist.ts is the ONLY layout file allowed to import Prisma" has no actual enforcement — `engine.ts` could add a Prisma import tomorrow and both guards would stay green |
| `src/lib/graph/layout/persist.ts` | 179-207 | No advisory lock / in-flight guard around read-compute-write in `computeAndPersistLayout` | ⚠️ Warning | Concurrent calls for the same repo (e.g. overlapping syncs) can interleave chunked writes and leave `CommitLayout` in a mixed state |
| `src/lib/graph/layout/__tests__/persist.test.ts` | 152-167 | Cross-repo leak test uses generic SHAs (`c1`..`c5`, `b1`) that could collide with other suites' seed data in the shared dev.db; one assertion (`mine.every(...)`) is tautological given how `mine` was constructed | ⚠️ Warning | Test could false-pass/false-fail depending on test execution order against the shared DB; not exploited today (each test file gets its own throwaway repo) |
| `src/lib/graph/layout/engine.ts` | 29-37 | `LAYOUT_VERSION`/`LAYOUT_SPACING` imported solely to be discarded via `void` statements | ℹ️ Info | Dead code; no functional impact |
| `src/lib/graph/layout/persist.ts` | 58-66; `engine.ts:72` | `refs` (branches/tags) queried and shaped into `LayoutInput` but never consumed by the engine | ℹ️ Info | Wasted queries; the discarded `isDefault` hint could have anchored the trunk to lane 0 and reduced (not eliminated) the CR-01 lane churn |
| `src/lib/graph/layout/persist.ts` | 117 | `readFrozenPositions` selects `x` but never reads it | ℹ️ Info | Unused column fetch; missed `x !== laneIdx` integrity check |
| `src/lib/graph/layout/persist.ts` | 199-204 | Each 500-row chunk wrapped in its own `$transaction` around a single already-atomic statement; overall multi-chunk persist is not atomic | ℹ️ Info | No correctness bug today (idempotent upsert), just wasted transaction overhead and a partial-failure window |
| `src/lib/graph/layout/topo-sort.ts` | 42-43 | Comparator never returns 0 for equal `(committerDate, sha)` pairs; duplicate-SHA input silently corrupts `remainingChildren` | ℹ️ Info | Unreachable via `persist.ts` (SHA is part of the PK) but the exported function has no defense if reused elsewhere |

No unresolved `TBD`/`FIXME`/`XXX` debt markers found anywhere under `src/lib/graph/layout/` (grep clean).

### Human Verification Required

None. All must-haves in this phase are code-level, deterministic, and verifiable by direct inspection, automated tests, and a reproducible standalone repro — no visual/UX/external-service behavior requires human judgment.

### Gaps Summary

**One Critical gap blocks the phase goal.** The phase's headline promise — "a pure-TS engine returns deterministic, first-parent-preserving lane positions that survive resync without visual reshuffle" — is not fully delivered. The engine (`engine.ts`) computes each commit's lane in Step C with zero awareness of the `frozen` map that `persist.ts` builds from previously-persisted, still-reachable positions. Only after the packer finishes does `layout()` overwrite each *individually frozen* commit's own `laneIdx` with its stored value; it never reserves that lane against being handed to a different, newly-computed commit walking the same weakly-connected component.

This was independently confirmed, not just accepted from `23-REVIEW.md`'s CR-01 finding:
1. Read `engine.ts` end-to-end and traced the review's exact scenario by hand against the actual Step C/D/E logic.
2. Wrote and ran a standalone Vitest repro (not part of the phase deliverable — created, executed, and deleted during this verification) that seeds a trunk `c1←c2←c3` plus a feature branch `s1` off `c2` (dated newer than `c3`), persists a first layout, then appends a new trunk commit `t4` (parent `c3`) with the resulting frozen map passed to a second `layout()` call.
3. Observed the actual runtime output: `t4` (whose only parent, `c3`, is frozen at lane 1) is assigned lane 0 — the frozen lane belonging to the unrelated feature branch `s1` — and its first-parent edge renders `fromLane 0 → toLane 1`, a lane jump that visually misrepresents `t4` as continuing `s1`'s branch rather than the trunk.

This is not a rare edge case: it fires whenever an active feature branch happens to hold a lower lane index than the trunk from a prior layout run — a routine, likely-common outcome of the packer's lowest-index-free-lane allocation rule (newer commits are visited first in topo order, and a branch tip newer than the trunk tip predictably claims the low lane on first sync).

Crucially, this exact invariant is stated as a must-have in Plan 03's own frontmatter — "new commits are assigned rows continuing above the maximum frozen row and **reuse lanes not occupied by a frozen/active branch** (D-01)" — and is demonstrably false for the lane dimension (the row dimension is correctly handled).

Neither `engine.test.ts`'s D-01 frozen test nor `persist.test.ts`'s lock-and-append tests exercise this path: both only test linear/trunk-plus-one-branch topologies where the packer's fresh computation happens to coincide with the frozen assignment, so the collision never surfaces despite the tests passing at 342/342.

**Required fix:** feed the frozen map into Step C's per-component packing loop — pre-reserve every frozen lane before packing so `allocLane` cannot hand it to an unfrozen commit, and force a new commit whose first parent is frozen to continue that parent's frozen lane. Add a regression test that seeds a frozen branch in a lower lane than the trunk and asserts a newly-appended trunk commit's lane matches its frozen parent's lane, not an arbitrary lower free lane.

**Secondary (non-blocking) issues** carried forward from `23-REVIEW.md` and independently confirmed: the public barrel (`index.ts`) re-exports the Prisma-backed `computeAndPersistLayout`, which will leak Prisma into any client-side consumer of `@/lib/graph/layout` (Phase 24's documented import path) unless fixed before Phase 24 build-out; unreachable commits are not frozen so `computeAndPersistLayout` is not idempotent for repos with force-pushed-away history; and the "persist.ts is the only file allowed to import Prisma" invariant has no actual enforcement (ESLint/test gaps). None of these block Phase 23's core deliverable but should be triaged before or during Phase 24.

---

_Verified: 2026-07-09T16:32:58Z_
_Verifier: Claude (gsd-verifier)_
