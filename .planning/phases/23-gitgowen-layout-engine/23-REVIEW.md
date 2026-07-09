---
phase: 23-gitgowen-layout-engine
reviewed: 2026-07-09T14:47:26Z
depth: standard
files_reviewed: 18
files_reviewed_list:
  - src/lib/graph/layout/types.ts
  - src/lib/graph/layout/spacing.ts
  - src/lib/graph/layout/version.ts
  - src/lib/graph/layout/topo-sort.ts
  - src/lib/graph/layout/engine.ts
  - src/lib/graph/layout/index.ts
  - src/lib/graph/layout/persist.ts
  - src/lib/graph/layout/__tests__/no-framework.test.ts
  - src/lib/graph/layout/__tests__/topo-sort.test.ts
  - src/lib/graph/layout/__tests__/engine.test.ts
  - src/lib/graph/layout/__tests__/persist.test.ts
  - src/lib/graph/layout/__tests__/__snapshots__/engine.test.ts.snap
  - src/__tests__/fixtures/layout/linear.json
  - src/__tests__/fixtures/layout/single-merge.json
  - src/__tests__/fixtures/layout/octopus.json
  - src/__tests__/fixtures/layout/orphan.json
  - src/__tests__/fixtures/layout/force-pushed.json
  - eslint.config.mjs
findings:
  critical: 1
  warning: 5
  info: 7
  total: 13
status: issues_found
---

# Phase 23: Code Review Report

**Reviewed:** 2026-07-09T14:47:26Z
**Depth:** standard
**Files Reviewed:** 18
**Status:** issues_found

## Summary

Reviewed the GitGowen layout engine (types, spacing, version, topo-sort, packer, barrel), the Prisma persistence adapter, all four test suites, the committed snapshot, five fixtures, and the ESLint guard. The pure engine is genuinely deterministic — I traced input-order independence through topo-sort (total ordering via date DESC / sha ASC), union-find component grouping, and the final row-unique sorts, and the committed snapshot matches a hand-trace of the force-pushed fixture. The raw SQL upsert correctly quotes strings, stamps `LAYOUT_VERSION` explicitly, and every persist.ts query is repoId-scoped.

However, the lock-and-append implementation has a real correctness hole: the packer computes lanes in complete ignorance of the frozen map, and frozen lanes are only applied as a post-hoc override. That means new commits are routinely assigned lanes that belong to frozen branches — traced concretely below — violating LAYOUT-04 first-parent continuity on the most common incremental path (a new trunk commit after a resync) and contradicting persist.ts's own documented semantics. Secondary issues: the barrel leaks Prisma into pure consumers, a no-op resync rewrites unreachable commits' rows, and the "framework-free" enforcement has multiple bypass routes (Prisma is not restricted at all; `.tsx` files evade both guards).

## Critical Issues

### CR-01: Packer ignores frozen lanes — new commits claim frozen branches' lanes, breaking LAYOUT-04 on resync

**File:** `src/lib/graph/layout/engine.ts:126-191` (Step C) and `src/lib/graph/layout/engine.ts:207-213` (final lane authority)
**Issue:** Step C computes `computedLane` from scratch on every run without consulting `frozen`. Frozen lanes are applied only afterwards as an override (`laneOf`, line 209-213). Nothing prevents `allocLane` from handing a *new* commit a lane index that is frozen for an *existing* branch, and nothing keeps a new commit's lane consistent with its frozen first parent's lane.

Concrete trace (common incremental case, not an edge case):

1. **First sync.** Trunk `c1←c2←c3` (main@c3, dates 0/60/120); feature `s1` off `c2` (date 150 — newer than the trunk tip, which is normal). Topo order emits newest-first, so `s1` is emitted first and `allocLane` gives it lane 0; `c3` (trunk tip) gets lane 1; `c2`/`c1` resolve to lane 0. Persisted/frozen: `s1=0, c3=1, c2=0, c1=0`.
2. **Resync** adds trunk commit `t4` (parent `c3`, date 200). The packer recomputes from scratch: `t4` is emitted first → `allocLane` → lane 0, reserving `c3` in lane 0; `s1` now computes to lane 1; `c3` computes to lane 0.
3. **Final lane authority:** frozen wins for old commits (`c3=1`, `s1=0`); `t4` keeps its computed lane 0.
4. **Result:** the new trunk tip `t4` renders in lane 0 — the frozen lane of feature branch `s1`, stacked directly above it — and its first-parent edge `t4→c3` goes `fromLane 0 → toLane 1`. LAYOUT-04 ("the first parent continues the child's lane") is violated, and the graph visually presents a trunk commit as a feature-branch commit. Every subsequent trunk commit inherits the wrong lane.

This also directly contradicts persist.ts's documented design (`persist.ts:15-17`): "Lanes of now-unreachable commits are NOT frozen, so they are reusable for new commits" — the stated contrapositive being that frozen lanes are *not* reusable. The packer has no concept of frozen lanes at all, so they are always reusable. The existing tests miss this because the D-01 test (`engine.test.ts:128-166`) and the persist test only exercise linear appends where the recomputed lanes happen to coincide with the frozen ones.

**Fix:** Feed the frozen constraints into Step C instead of overriding after the fact:
```ts
// Inside the per-component loop, before packing:
// 1. Pre-reserve frozen lanes so allocLane never hands them to new commits.
// 2. When placing a frozen commit, force its lane to the frozen value.
for (const c of slice) {
  const f = frozen?.get(c.sha);
  let myLane: number;
  if (f !== undefined) {
    myLane = f.laneIdx - laneBase;            // frozen lane is authoritative
    while (lanes.length <= myLane) lanes.push(null);
    // clear any other reservations for c as today
  } else {
    // existing lowest-reserved / allocLane logic, but allocLane must skip
    // lanes currently reserved by frozen commits' pending first parents
  }
  // reserve parentShas[0] in myLane as today — a frozen parent's reservation
  // then lands in the frozen lane, so new children continue the right lane.
}
```
(The component `laneBase` offsets need care: frozen lanes are absolute, so either pack frozen-bearing components against absolute lanes or compute `laneBase` from the frozen span.) At minimum, a new commit whose first parent is frozen must continue the parent's *frozen* lane, and `allocLane` must not allocate a lane index held by any frozen commit in the component.

## Warnings

### WR-01: Barrel re-exports the Prisma adapter — pure consumers transitively import `@/lib/prisma`

**File:** `src/lib/graph/layout/index.ts:21`
**Issue:** `index.ts` re-exports `computeAndPersistLayout` from `persist.ts`, which imports `@/lib/prisma` at module top level. The barrel's own header says consumers are "Phase 24's useGraphLayout hook" — client-side React code. Any client module doing `import { layout, LAYOUT_SPACING } from "@/lib/graph/layout"` will pull the Prisma client into the client bundle (Next.js will fail the build or leak server-only code; barrel re-exports are not reliably tree-shaken because `@/lib/prisma` instantiates a client as a side effect). This undercuts the entire framework-free seam the phase built.
**Fix:** Remove `export { computeAndPersistLayout } from "./persist"` from the barrel. Server callers should import `@/lib/graph/layout/persist` directly (mirroring how persist.ts is already the documented "only Prisma-touching file"). Alternatively add `import "server-only"` to persist.ts so a client-side import fails loudly at build time.

### WR-02: No-op resync rewrites unreachable commits' rows — persist is not idempotent

**File:** `src/lib/graph/layout/engine.ts:197-205`, `src/lib/graph/layout/persist.ts:110-134`
**Issue:** `readFrozenPositions` drops unreachable commits from the frozen map, so the engine re-rows them starting at `maxFrozenRow + 1` on every run. After a force-push, the first persist interleaves unreachable rows (e.g. rows 2-3 in the force-pushed snapshot); the *next* run — even with zero repo changes — reassigns them above all reachable rows (e.g. 6-7) and the upsert rewrites them. Running `computeAndPersistLayout` twice with an unchanged repo produces two different persisted layouts, and the UI shows force-pushed commits jumping position on a no-change resync. This violates the spirit of D-01 ("history never visually reshuffles") for a whole class of commits and makes the pipeline non-idempotent.
**Fix:** Either (a) also freeze unreachable rows (freeze `row` but not `laneIdx` if lane reuse is the goal), or (b) accept re-rowing but make it stable by freezing unreachable positions once they have been laid out at the current version — e.g. include unreachable rows in the frozen map for `row` purposes and only release their lanes.

### WR-03: "persist.ts is the only file allowed to import Prisma" is not enforced anywhere; `.tsx` files evade both guards

**File:** `eslint.config.mjs:24-44`, `src/lib/graph/layout/__tests__/no-framework.test.ts:22-37`
**Issue:** Several enforcement gaps against the phase's stated invariants:
1. Neither the ESLint rule nor the no-framework test restricts `@prisma/client` / `@/lib/prisma`. `engine.ts` could import Prisma tomorrow and both guards stay green — yet the phase's core invariant is "persist.ts is the ONLY layout file allowed to import Prisma".
2. The ESLint `files` glob is `**/*.ts` and the test filters `entry.name.endsWith(".ts")` with no `.tsx` — a `src/lib/graph/layout/Foo.tsx` importing React would evade *both* guards.
3. `persist.ts` is fully exempted from the ESLint block (`ignores`) and from the test, so nothing enforces its own documented rule "may import Prisma, but never Pixi/React".
4. The test regex misses dynamic `import("react")`, `export ... from "react"`, and `pixi.js` subpath imports (`pixi.js/lib/...`).
**Fix:** (1) Add a third pattern group `["@prisma/*", "@/lib/prisma"]` to the ESLint block (persist.ts stays on the ignore list for that group only, via a separate config entry). (2) Change globs/filters to `**/*.{ts,tsx}` / `.ts`+`.tsx`. (3) Give persist.ts its own config entry with the Pixi/React restriction (no Prisma restriction). (4) Extend the regex with `import\s*\(` and `export[^;]*?from`, and use `pixi\.js(?:\/[^"']*)?`.

### WR-04: No concurrency guard around read-compute-write in computeAndPersistLayout

**File:** `src/lib/graph/layout/persist.ts:179-207`
**Issue:** `computeAndPersistLayout` reads frozen positions, computes, then writes in multiple independent transactions (one per 500-row chunk). There is no advisory lock, sync-in-flight check, or version/CAS. If it runs concurrently with a sync (or with itself) for the same repo, the two runs can read different inputs, compute different layouts, and interleave chunk writes — leaving CommitLayout with rows from two different layouts, including two commits persisted with the same `y` (row collision) or lane assignments from incompatible packings. The codebase already has a `SyncAlreadyInFlightError` convention (referenced in `types.ts:45`) but this entry point does not participate in it.
**Fix:** Run `computeAndPersistLayout` under the same per-repo sync mutex/in-flight guard used by the sync pipeline, or document loudly at the export that callers MUST serialize it per repo. Wrapping all chunks in one transaction would additionally make the persist atomic.

### WR-05: Cross-repo leak test can false-fail on generic SHAs in the shared dev.db

**File:** `src/lib/graph/layout/__tests__/persist.test.ts:152-167`
**Issue:** The ASVS scoping test scans **all** CommitLayout rows (`where: {}`) and throws if any row with a commitSha in `{c1, c2, c3, b1, c4, c5}` carries a different repoId. These SHAs are generic; other test suites seeding the shared dev.db (e.g. reachability tests using similar `c1`-style SHAs) can legitimately own a `CommitLayout` row with `commitSha = "c1"` under their own repoId — this test would then fail even though nothing leaked. Additionally, `expect(mine.every((r) => r.repoId === repoId)).toBe(true)` at line 165 is tautological: `mine` was constructed by filtering on that exact predicate two lines above, so it can never fail.
**Fix:** Assert scoping positively instead: `prisma.commitLayout.findMany({ where: { repoId } })` returns exactly the 6 expected SHAs, and `prisma.commitLayout.count({ where: { repoId: { not: repoId }, commitSha: { in: [...] } } })` is unchanged before/after the run (delta check), or use collision-proof seeded SHAs (prefix with the seeded repoId). Delete the tautological assertion.

## Info

### IN-01: Dead imports voided in engine.ts

**File:** `src/lib/graph/layout/engine.ts:29-37`
**Issue:** `LAYOUT_VERSION` and `LAYOUT_SPACING` are imported solely to be discarded with `void` statements, justified as "module dependency surface". They serve no runtime or type purpose; the barrel already exposes both. This is dead code that will confuse future readers into thinking the engine consumes them.
**Fix:** Delete the two imports and the `void` statements (lines 29-37).

### IN-02: `refs` (branches/tags) are queried and passed but never used by the engine

**File:** `src/lib/graph/layout/persist.ts:58-66`, `src/lib/graph/layout/engine.ts:72`
**Issue:** `buildLayoutInput` runs two DB queries (Branch, GitTag) to populate `input.refs`, and the engine explicitly ignores them ("only `input.commits` drives the packer"). Two wasted queries per layout run, and the `isDefault` trunk hint — which would let the packer pin the default branch to lane 0 and reduce the CR-01 lane-churn — is discarded.
**Fix:** Either drop the refs queries until a consumer exists, or use `refs.branches` (isDefault head) to seed the trunk's lane-0 priority in the packer.

### IN-03: `readFrozenPositions` selects `x` but never uses it

**File:** `src/lib/graph/layout/persist.ts:117`
**Issue:** The select includes `x: true`; the loop only reads `laneIdx` and `y`. Unused column fetch; also a missed integrity check — `x !== laneIdx` would indicate a corrupt row (D-02 says they mirror).
**Fix:** Remove `x: true`, or keep it and skip/log rows where `x !== r.laneIdx`.

### IN-04: `$transaction` wraps a single statement per chunk; overall persist is non-atomic

**File:** `src/lib/graph/layout/persist.ts:199-204`
**Issue:** Each chunk's interactive `$transaction` contains exactly one `$executeRawUnsafe` — a single SQLite statement is already atomic, so the wrapper adds overhead and no safety. Meanwhile the multi-chunk persist as a whole is *not* atomic: a failure between chunks leaves a mixed old/new layout (self-healing on retry only because of upsert idempotency).
**Fix:** Drop the per-chunk `$transaction`, or invert it: one transaction around all chunks.

### IN-05: `AT()` helper builds invalid timestamps for min >= 10; raw SQL seeds interpolate without escaping

**File:** `src/lib/graph/layout/__tests__/persist.test.ts:25-42`
**Issue:** `AT(min)` produces `"2026-01-01T00:0${min}:00.000Z"` — `AT(10)` yields the invalid `00:010:00`. Works today (0-5) but is a trap for whoever adds a sixth commit block. The `seedCommit`/`seedParent` helpers also interpolate `sha`/`repoId` directly into raw SQL without the `sqlQuote` treatment persist.ts uses (test-only inputs, but the pattern invites copy-paste into production code).
**Fix:** `` const AT = (min: number) => `2026-01-01T00:${String(min).padStart(2, "0")}:00.000Z` ``; use parameterized `$executeRaw` tagged template for the seeds.

### IN-06: D-03 stale-row test asserts only the version restamp, not the recomputed position

**File:** `src/lib/graph/layout/__tests__/persist.test.ts:129-150`
**Issue:** After staling `c1` (the root), the recompute assigns it a row *above* every frozen row (root rendered at the top of the graph — a visually inverted layout). The test only checks `layoutVersion` was restamped and other rows held; it never asserts where `c1` landed, so the odd placement of partially-stale rows is silently locked in as behavior nobody looked at.
**Fix:** Assert `after["c1"].y` explicitly (documenting the above-max-frozen-row placement as intended), or note in the test why the position is unspecified.

### IN-07: topo-sort comparator never returns 0 and duplicate-SHA input is unvalidated

**File:** `src/lib/graph/layout/topo-sort.ts:42-43`
**Issue:** `cmp` returns `1` when dates and SHAs are both equal — an inconsistent comparator if the input ever contains duplicate SHAs. Duplicates also silently corrupt `remainingChildren` (the `bySha` map dedupes, counts do not), producing wrong topo output rather than an error. Unreachable via persist.ts (SHA is part of the PK) but the function is exported and fixture-fed.
**Fix:** `(a.sha < b.sha ? -1 : a.sha > b.sha ? 1 : 0)`, and optionally throw `LayoutCycleError` (or a new error) when `bySha.size !== commits.length`.

---

_Reviewed: 2026-07-09T14:47:26Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
