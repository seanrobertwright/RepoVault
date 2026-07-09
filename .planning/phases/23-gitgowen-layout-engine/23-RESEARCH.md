# Phase 23: GitGowen Layout Engine - Research

**Researched:** 2026-07-09
**Domain:** Deterministic DAG layout (git commit-graph lane packing) in pure TypeScript
**Confidence:** HIGH

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

- **D-01 — Resync stability: Lock-and-append + reclaim freed lanes.** On resync, persisted *reachable* commits keep their stored `x/y/laneIdx` untouched (byte-stable). Only new tip commits AND the force-push-reconciled range recompute. Lanes freed by now-unreachable commits become reusable for *new* branches only — existing reachable positions never move. Resolves the `.planning/research/SUMMARY.md` line 213 open question; satisfies success criterion 5 + pitfall #4.
- **D-02 — Coordinate contract: Grid units + exported spacing hints.** The engine emits abstract grid coordinates: `laneIdx` (int) and a topological row index (int). `CommitLayout.x/y` store these raw grid indices, NOT pixels. The engine additionally exports recommended spacing constants (column width / row height) as plain framework-free data; Phase 24's Pixi renderer applies or overrides them. Spacing tweaks never re-persist layout data or bump `layoutVersion`.
- **D-02a — Spacing-hint constants live in a framework-free module** so they can be exported from `src/lib/graph/layout/` without violating LAYOUT-01's zero-Pixi/React import constraint.
- **D-03 — Wire `layoutVersion` now, following the `classifyingVersion` pattern.** Single-source-of-truth `LAYOUT_VERSION` const in a dedicated leaf module (mirrors `src/lib/graph/classifier/version.ts`). Persisted rows stamp `LAYOUT_VERSION` on write; on read, any row with `layoutVersion < LAYOUT_VERSION` is treated as stale and recomputed (then D-01 lock-and-append applies to the rest). Bumping the const = clean one-time full recompute — the escape hatch for lock-and-append when the packing algorithm itself changes.
- **D-04 — Lay out unreachable commits + flag them.** The engine positions force-push-orphaned (`unreachable=true`) commits too — as off-trunk weakly-connected bands — and marks each such position with an `unreachable` flag in the output. Phase 24's "Show rewritten history" toggle filters on that flag with no re-layout. Flagged-dead commits do not block lane reuse (consistent with D-01).

### Claude's Discretion

- Exact octopus-merge edge routing (LAYOUT-06 requires `max(N,2)` lane-width reservation and no crash/dropped edges; the specific routing is open).
- How orphan bands are spatially separated (vertical gap vs offset) — LAYOUT-07 requires "separate weakly-connected bands"; the arrangement is open.
- Edge representation shape in the `edges` output collection.
- Precise fixture construction (LAYOUT-09 fixes the five scenarios: linear, single-merge, octopus, orphan, force-pushed range).

### Deferred Ideas (OUT OF SCOPE)

None deferred. All rendering/interaction concerns (Pixi/React rendering, pan/zoom, theming, commit drawer, `?c={sha}` URL state, applying pixel spacing, real-repo UAT) are scoped to **Phase 24**, not deferred backlog. This phase produces data the Phase 24 renderer consumes.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| LAYOUT-01 | Pure-TS module in `src/lib/graph/layout/` accepts `{commits, parents, refs}`, returns `{positions, edges, laneCount}`, zero Pixi/React imports | § Recommended Project Structure (pure engine split); § Pitfall 7 (keep Prisma out of engine); import-graph test in § Validation Architecture |
| LAYOUT-02 | Output byte-identical for identical input (deterministic — Vitest snapshot) | § Pattern 3 (Determinism mechanics); § Pitfall 3; snapshot test map |
| LAYOUT-03 | Topologically ordered with `(committerDate DESC, sha ASC)` tiebreakers | § Pattern 1 (Deterministic topological sort); § Pitfall 1 (date-only sort is NOT topological) |
| LAYOUT-04 | First parent (`parentIndex=0`) shares child's lane when possible | § Pattern 2 (lane packing / reserve-for-first-parent); pvigier branch-child rule |
| LAYOUT-05 | Closed lanes reused for new branches (minimal width) | § Pattern 2 (freed-lane reuse, lowest-index-free policy) |
| LAYOUT-06 | Octopus (parents > 2) lays out without crashing — 3-parent fixture | § Pattern 2 (per-parent lane reservation, `max(N,2)`); § Pitfall 4 |
| LAYOUT-07 | Orphan branches render as separate weakly-connected bands | § Pattern 4 (weakly-connected components / multi-root); § Pitfall 5 |
| LAYOUT-08 | Persist to `CommitLayout`; resync preserves positions where possible | § Pattern 5 (lock-and-append persistence); § Pitfall 2 (row-index stability) |
| LAYOUT-09 | Vitest fixtures: linear, single-merge, octopus, orphan, force-pushed range | § Validation Architecture (fixture suite + snapshot) |
</phase_requirements>

## Summary

This phase implements a hand-rolled, framework-free git commit-graph layout engine — a topological sort plus a **pvigier-style active-lanes packer** — under `src/lib/graph/layout/`. The engine takes plain DTOs (`{commits, parents, refs}`) and returns grid-unit positions, edges, and a lane count. It is fixture-driven (no runtime DB access in the pure engine), deterministic to the byte, and persists to the existing `CommitLayout` table via a thin, separate adapter. All the hard prerequisites already exist on the hardened Phase 20-22 base: the `CommitParent` join table with `parentIndex` (first-parent basis), the `Commit.unreachable` flag (from `reachability.ts`), the `CommitLayout` schema with exactly the needed columns, and the `classifier/version.ts` leaf-module precedent that D-03's `LAYOUT_VERSION` mirrors verbatim.

The algorithm is well-understood and small (~200-400 LOC per the v1.2 research). The pvigier approach maintains a list of active lanes where each index is a column; a commit continues its first-parent-child's lane (trunk preservation), additional merge parents each claim a new or reused lane, and lanes are freed for reuse when a branch closes. The two genuinely subtle problems are (1) making the topological order *both* valid and deterministic — sorting by `committerDate DESC` alone is **not** a topological order and will place parents below children — and (2) keeping row indices *append-stable* across resyncs so that adding tip commits never renumbers existing history (the core of D-01 byte-stability). Both have known, concrete solutions documented below.

**Primary recommendation:** Split the module into a **pure compute core** (`types.ts`, `spacing.ts`, `version.ts`, `topo-sort.ts`, `engine.ts` — zero I/O, zero Prisma, zero Pixi/React) and a **thin persistence adapter** (`persist.ts` — the only file that imports Prisma). Order commits with a priority-queue topological sort (Kahn's algorithm, ready-set ordered by `committerDate DESC, sha ASC`). Anchor row indices to be append-stable (persist the row index; new commits continue from the persisted max) so lock-and-append is byte-stable. Lock the whole thing with a Vitest snapshot test spanning all five fixtures, and enforce the zero-Pixi/React rule with an ESLint `no-restricted-imports` override scoped to `src/lib/graph/layout/**` plus an import-graph assertion test.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Topological ordering of commits | Domain / compute (pure TS) | — | No I/O; pure function of `{commits, parents}`; must be testable in a Node worker off fixtures |
| Lane assignment (packing) | Domain / compute (pure TS) | — | Core algorithm; zero framework/DB dependency (LAYOUT-01) |
| Edge derivation | Domain / compute (pure TS) | — | Derived from parent relations + assigned lanes; data-only output for Phase 24 |
| Spacing-hint constants | Domain / compute (pure TS, leaf) | — | Framework-free data (D-02a); consumed by Phase 24 renderer, not applied here |
| `LAYOUT_VERSION` source of truth | Domain / compute (leaf module) | — | Mirrors `classifier/version.ts`; breaks import cycle (D-03) |
| Persist / read `CommitLayout` | Persistence adapter | Database (SQLite via Prisma) | Only tier allowed to touch Prisma; lock-and-append + staleness lives here, keeps engine pure |
| Resync reconciliation (which rows recompute) | Persistence adapter | Domain (calls engine on the delta) | Reads existing rows + `Commit.unreachable`, decides delta, invokes pure engine on new/stale set |
| Rendering / pan-zoom / theming | **Phase 24 (out of scope)** | — | Explicitly deferred; this phase only emits data |

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| TypeScript | 5.x (project) | The entire engine | Already the project language; zero new deps — algorithm is hand-rolled per locked v1.2 decision |
| Vitest | ^4.1.0 (already installed) | Snapshot + unit tests, fixture suite | Project test runner; native `toMatchSnapshot` gives the byte-identical lock (LAYOUT-02/09) `[VERIFIED: package.json]` |
| Prisma Client | ^7.4.1 (already installed) | `CommitLayout` persistence (adapter file only) | Existing ORM; libsql adapter already wired `[VERIFIED: package.json]` |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `@vitest-environment node` pragma | n/a (Vitest built-in) | Run pure-engine tests without jsdom | Engine tests need no DOM — matches `sync/__tests__/reachability.test.ts` pattern; faster + closer to real runtime `[VERIFIED: codebase grep]` |
| ESLint `no-restricted-imports` | eslint ^9 (already installed) | Enforce zero Pixi/React in `layout/**` | Success criterion 4 — add a scoped override in `eslint.config.mjs` `[VERIFIED: eslint.config.mjs]` |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Hand-rolled pvigier packer | `d3-dag` | **Rejected in v1.2 research** — freezes at target scale (its own issue #68). Locked decision; do not reintroduce. `[CITED: STATE.md / SUMMARY.md]` |
| Hand-rolled packer | `gitgraph.js` / `@gitgraph/*` | Rendering-coupled, opinionated styling, not a pure layout core; violates the zero-framework + deterministic-persistence contract |
| Vitest `toMatchSnapshot` | Custom deterministic-JSON diff harness | Don't hand-roll — Vitest snapshot already gives stable serialization + `-u` update workflow (see § Don't Hand-Roll) |

**Installation:** None. This phase installs **zero external packages** — the algorithm is hand-rolled (locked v1.2 decision) and every tool it needs (TypeScript, Vitest, Prisma, ESLint) is already in `package.json`.

## Package Legitimacy Audit

> This phase installs **no external packages**. The layout engine is hand-rolled pure TypeScript per the locked v1.2 decision (d3-dag explicitly rejected). Vitest, Prisma, and ESLint are pre-existing project dependencies verified in `package.json`. No registry lookups, no slopsquatting surface, no `checkpoint:human-verify` install gates required.

| Package | Registry | Verdict | Disposition |
|---------|----------|---------|-------------|
| *(none — nothing installed)* | — | — | — |

**Packages removed due to [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** none

## Architecture Patterns

### System Architecture Diagram

```
                          ┌─────────────────────────────────────────────┐
                          │        PURE COMPUTE CORE (no I/O)            │
                          │        src/lib/graph/layout/                 │
   {commits,             │                                              │
    parents,   ─────────▶│  topo-sort.ts                                │
    refs}                │   • Kahn's algo, ready-set ordered by        │
   (plain DTOs           │     (committerDate DESC, sha ASC)  ──┐       │
    from Commit/         │   • cycle guard, missing-parent = root│      │
    CommitParent/        │                                       ▼      │
    Branch/Tag)          │  engine.ts (lane packer)                     │
                          │   • active-lanes list (append-only)          │
                          │   • first-parent → same lane (LAYOUT-04)     │
                          │   • extra parents → new/reused lane (05,06)  │
                          │   • WCC bands for orphans (LAYOUT-07)        │
                          │   • emits grid ints + unreachable flag       │
                          │        │                                     │
                          │  types.ts  spacing.ts  version.ts (leaves)   │
                          └────────┼─────────────────────────────────────┘
                                   │ {positions, edges, laneCount}
                                   ▼
                          ┌─────────────────────────────────────────────┐
                          │   PERSISTENCE ADAPTER (imports Prisma)      │
                          │   src/lib/graph/layout/persist.ts            │
                          │   • read existing CommitLayout (reachable)   │
                          │   • staleness: layoutVersion < LAYOUT_VERSION│
                          │   • lock-and-append: keep reachable x/y/lane │
                          │   • compute delta → call pure engine         │
                          │   • write CommitLayout (INSERT OR IGNORE /   │
                          │     upsert), stamp LAYOUT_VERSION            │
                          └────────┬─────────────────────────────────────┘
                                   ▼
                          CommitLayout table (SQLite)   ──▶  Phase 24 renderer
                          (x, y, laneIdx, layoutVersion)     (applies spacing hints)
```

*File-to-responsibility detail is in the Component Responsibilities structure below; the diagram shows data flow only.*

### Recommended Project Structure
```
src/lib/graph/layout/
├── types.ts          # LayoutInput, LayoutResult, Position, Edge DTOs (framework-free leaf)
├── spacing.ts        # LAYOUT_SPACING constants (col width / row height) — D-02a, leaf
├── version.ts        # LAYOUT_VERSION const — D-03, leaf (mirrors classifier/version.ts)
├── topo-sort.ts      # deterministic topological sort (LAYOUT-03) — pure
├── engine.ts         # the lane packer: topo → lanes → edges (LAYOUT-01,04,05,06,07) — pure
├── persist.ts        # CommitLayout read/write + lock-and-append + staleness (LAYOUT-08) — imports Prisma
├── index.ts          # public API re-exports (incl. re-export LAYOUT_VERSION per version pattern)
└── __tests__/
    ├── engine.test.ts        # unit + snapshot across fixtures (@vitest-environment node)
    ├── persist.test.ts       # lock-and-append / resync preservation (real-DB fixture, node env)
    ├── no-framework.test.ts  # import-graph assertion: zero Pixi/React (LAYOUT-01, criterion 4)
    └── __snapshots__/        # committed Vitest snapshots (the byte-identical lock)

src/__tests__/fixtures/layout/
├── linear.json         # LAYOUT-09 scenario 1
├── single-merge.json   # scenario 2
├── octopus.json        # scenario 3 (3-parent merge)
├── orphan.json         # scenario 4 (two weakly-connected components)
└── force-pushed.json   # scenario 5 (old tip → new tip; some commits unreachable)
```

**Rationale:** The split mirrors the classifier's proven shape — `version.ts` leaf + a pure core + a persistence layer. Only `persist.ts` imports Prisma; the engine stays fixture-testable in a Node worker (matches `reachability.test.ts` `@vitest-environment node`). The `index.ts` re-export of `LAYOUT_VERSION` from `version.ts` is the exact cycle-break pattern `classifier.ts` uses (`export { CLASSIFYING_VERSION }`).

### Pattern 1: Deterministic Topological Sort (LAYOUT-03)
**What:** Order commits parent-before-child (or child-before-parent, consistently) using a topological sort whose *tie-break among ready nodes* is `(committerDate DESC, sha ASC)`.
**When to use:** Always — this is the entry point that makes everything else deterministic and correct.
**Why it matters:** Sorting the commit array purely by `committerDate DESC` is **NOT a topological order**. Committer dates can lie (rebases, cherry-picks, clock skew, `--date` overrides), so a naive date sort can place a child *before* one of its parents, breaking lane assignment and edge routing. The date is only a *tiebreaker* inside a real topo sort.

```typescript
// Source: Kahn's algorithm + pvigier temporal-topological ordering
// [CITED: pvigier.github.io/2019/05/06/commit-graph-drawing-algorithms.html]
// Process newest -> oldest: a child is emitted before its parents so it can
// "reserve" its parents' lanes. Ready set = commits whose children are all emitted.
function topoSort(
  commits: LayoutCommit[],           // {sha, committerDate, parentShas}
): LayoutCommit[] {
  const bySha = new Map(commits.map(c => [c.sha, c]));
  // childCount = number of in-set children still unemitted (indegree for reverse walk)
  const remainingChildren = new Map<string, number>();
  for (const c of commits) remainingChildren.set(c.sha, 0);
  for (const c of commits)
    for (const p of c.parentShas)
      if (bySha.has(p)) remainingChildren.set(p, remainingChildren.get(p)! + 1);

  // ready = no unemitted children (tips). Deterministic ordering of the ready set:
  const cmp = (a: LayoutCommit, b: LayoutCommit) =>
    b.committerDate - a.committerDate || (a.sha < b.sha ? -1 : 1); // date DESC, sha ASC
  const ready = commits.filter(c => remainingChildren.get(c.sha) === 0).sort(cmp);

  const out: LayoutCommit[] = [];
  const emitted = new Set<string>();
  while (ready.length) {
    ready.sort(cmp);                 // keep ready set ordered (small; or use a heap)
    const c = ready.shift()!;
    out.push(c);
    emitted.add(c.sha);
    for (const p of c.parentShas) {
      if (!bySha.has(p)) continue;   // missing parent = boundary/root, skip (see Pitfall 6)
      const n = remainingChildren.get(p)! - 1;
      remainingChildren.set(p, n);
      if (n === 0) ready.push(bySha.get(p)!);
    }
  }
  // Cycle guard: git DAGs are acyclic, but corrupt fixtures aren't (Pitfall 6)
  if (out.length !== commits.length)
    throw new Error(`layout topo-sort: cycle or unreachable subset (${out.length}/${commits.length})`);
  return out;
}
```
*(For 2,000-commit repos a plain array + re-sort is fine; a binary heap is an optional optimization, not required for correctness.)*

### Pattern 2: Active-Lanes Packer (LAYOUT-04/05/06)
**What:** Walk the topo order (newest→oldest). Maintain `lanes: (string | null)[]` — index = lane column, value = the SHA that lane is currently *reserved for* (i.e., a child is waiting for that parent below). Each commit takes the lane a child reserved for it; its first parent inherits that same lane (trunk preservation); extra parents each get a new or reused lane.
**When to use:** The core of the engine, after topo sort.

Algorithm per commit `c` at row `i` (newest = row 0, or root-anchored — see Pitfall 2):
1. **Find `c`'s lane.** Look for a lane reserved for `c.sha`. If found, `c` occupies it. If several lanes are reserved for `c` (a merge target reached from multiple branches), keep the **lowest-index** one as `c`'s lane and **free** (`null`) the others *after* recording their incoming edges — this closes merged-in branches for reuse (LAYOUT-05). If no lane is reserved (a tip / branch head / orphan root), assign the **lowest-index free lane**, or append if none free.
2. **First-parent continuation (LAYOUT-04).** Reserve `c`'s lane for `c.parentShas[0]` (`parentIndex=0`). The trunk continues straight down the same column.
3. **Merge parents (LAYOUT-06, octopus).** For each `c.parentShas[1..N-1]`, allocate a lane (lowest-index free, else append) and reserve it for that parent. An N-parent octopus reserves N-1 extra lanes; overall the merge visually spans `max(N, 2)` lanes. Never drop a parent; assert `c.parentShas.length >= 1`.
4. **Record position + edges.** `position = { sha: c.sha, laneIdx: c's lane, row: i, unreachable: c.unreachable }`. For each parent, push an edge `{ childSha, parentSha, parentIndex, fromLane, toLane }`.

```typescript
// Source: pvigier active-branches packer, adapted for first-parent trunk + lane reuse
// [CITED: pvigier.github.io/2019/05/06/commit-graph-drawing-algorithms.html]
// Key invariant: lanes are only appended or reused-when-null — never shifted.
// Straight lanes = no reshuffle. lowest-index-free reuse = determinism (Pattern 3).
function allocLane(lanes: (string | null)[]): number {
  const free = lanes.indexOf(null);
  if (free !== -1) return free;
  lanes.push(null);
  return lanes.length - 1;
}
```

**Octopus detail (Claude's discretion, LAYOUT-06):** the simplest correct routing is "each parent claims its own lane, edges are straight-into the merge row." Fancier fan-in curves are Phase 24's concern — the engine only needs to emit N distinct edges with distinct `toLane` values and never crash.

### Pattern 3: Determinism Mechanics (LAYOUT-02)
**What:** Concrete rules that make the output byte-identical run-to-run.
**Rules (all required):**
- Topological order fully determined by `(committerDate DESC, sha ASC)` tiebreak (Pattern 1).
- Lane reuse **always picks the lowest-index free lane**; appends go to the end. No "any free lane."
- **Output collections are plain sorted arrays, never `Set`/`Map`.** Sets serialize by insertion order (fragile); sort `positions` by `row` then `laneIdx`, sort `edges` by `(childSha, parentIndex)` before returning.
- **No non-determinism sources in the engine:** no `Date.now()`, no `Math.random()`, no `Object.keys()` iteration over externally-built maps without sorting, no reliance on input array order (derive order from topo sort, not from `commits[]` order).
- Lock with a Vitest **snapshot** test across all five fixtures; commit the `__snapshots__/` directory.

### Pattern 4: Weakly-Connected Component Bands (LAYOUT-07)
**What:** Orphan branches (no common ancestor) must render as separate bands, not interleaved.
**How:** Before/within packing, group commits into weakly-connected components over the parent-edge graph (union-find over `{child, parent}` pairs where both are in-set). Lay out each component's lanes independently, then place components in disjoint lane ranges **or** with a vertical row gap (arrangement is Claude's discretion). A deterministic component order is required — sort components by their tip's `(committerDate DESC, sha ASC)`.
**Don't:** let two components share/reuse each other's lanes mid-band — that's what makes orphans "invisible or crash" (Pitfall 5). Reuse is *within* a band.

### Pattern 5: Lock-and-Append Persistence (LAYOUT-08, D-01/D-03)
**What:** The `persist.ts` resync path. Existing reachable positions are immutable; only the delta recomputes.
**Flow:**
1. Read existing `CommitLayout` rows for the repo. Partition into **fresh** (`layoutVersion === LAYOUT_VERSION`) and **stale** (`< LAYOUT_VERSION` → recompute, D-03).
2. Existing **reachable + fresh** rows keep their exact `x/y/laneIdx`.
3. The delta = new commits ∪ force-push-reconciled range ∪ stale rows. Feed the delta (plus the frozen positions as fixed constraints) to the engine.
4. New commits get **append-stable** row indices (continue from persisted max — Pitfall 2) and reuse lanes freed by now-`unreachable` commits (D-01/D-04) — but only for *new* placements; reachable rows never move.
5. Write via `INSERT OR IGNORE` / upsert (mirrors `sync/persist.ts` raw-SQL pattern — libsql rejects `createMany({skipDuplicates})`), stamping `LAYOUT_VERSION` on every write (mirrors `deterministic.ts` `writeClassification`).
6. Bumping `LAYOUT_VERSION` = every row is stale = clean one-time full recompute (the escape hatch).

### Anti-Patterns to Avoid
- **Date-only ordering** instead of a real topological sort (Pitfall 1).
- **Newest-commit-is-row-0 without append-stable anchoring** — reshuffles every resync (Pitfall 2).
- **Importing Prisma (or anything transitively pulling React/Pixi) into `engine.ts`** — breaks fixture-only testing and the LAYOUT-01 rule (Pitfall 7).
- **Emitting `Set`/`Map` in the output** — non-deterministic serialization (Pattern 3).
- **Applying pixel spacing inside the engine** — violates D-02; keep grid ints, export spacing as data.
- **Recomputing all positions on resync** — violates D-01 byte-stability.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Byte-identical output verification | A custom JSON-diff / golden-file harness | Vitest `toMatchSnapshot` + committed `__snapshots__/` | Native, stable serialization, `-u` update flow, already the project runner |
| Zero-Pixi/React enforcement | A custom AST import scanner | ESLint `no-restricted-imports` scoped override + a small import-graph assertion test | Runs in existing `npm run lint`; declarative; criterion 4 |
| `CommitLayout` bulk write dedupe | `createMany({skipDuplicates})` | Raw `INSERT OR IGNORE` via `$executeRawUnsafe` in a `$transaction` | libsql adapter **rejects** `skipDuplicates` — established project fact (16-02 decision) |
| Version invalidation plumbing | A bespoke migration/flag scheme | Copy the `classifier/version.ts` leaf + staleness-on-read pattern | Proven in Phase 21 (COST-03); D-03 mandates this exact shape |

**Key insight:** The *algorithm* is deliberately hand-rolled (d3-dag rejected), but the *scaffolding around it* — snapshotting, lint enforcement, bulk upsert, version invalidation — all has an existing project-blessed pattern. Reuse those; only the packer is net-new code.

## Runtime State Inventory

> Included because this phase persists to a table and wires a version invalidation const. It is otherwise greenfield (a new module), not a rename/refactor.

| Category | Items Found | Action Required |
|----------|-------------|------------------|
| Stored data | `CommitLayout` table exists but is **empty** — Phase 18 never executed, so no prior layout rows exist for any repo. | None — no migration of existing layout data. First engine run populates it fresh. |
| Live service config | None — the engine touches no external service; it reads DTOs and writes SQLite. | None. |
| OS-registered state | None. | None. |
| Secrets/env vars | None — no new env vars; no secrets referenced. | None. |
| Build artifacts | None — new TS module, no compiled/installed artifact carrying a renamed name. | None. |

**Schema note:** `CommitLayout` already has `x, y, laneIdx, layoutVersion @default(1)` and composite `@@id([repoId, commitSha])` with cascade FK to `Commit`. The `unreachable` flag for D-04 is **read from `Commit.unreachable`** (already populated by `reachability.ts`) and carried in the *output DTO* — it does **not** need a new `CommitLayout` column. Confirm during planning whether `x` and `laneIdx` are intended as distinct grid axes (likely `x === laneIdx` column-grid, `y === row`-grid); if they carry the same value that is acceptable and needs no migration. **No migration is expected for this phase.**

## Common Pitfalls

### Pitfall 1: Date sort masquerading as topological order
**What goes wrong:** Commits ordered by `committerDate DESC` alone place a child before *or after* its parents inconsistently; lane assignment then routes edges backward or to unassigned lanes.
**Why it happens:** Committer dates are not monotonic with ancestry — rebases, cherry-picks, `--date`, and clock skew reorder them.
**How to avoid:** Real topological sort (Kahn's, Pattern 1); `(committerDate DESC, sha ASC)` is only the tiebreak among *ready* nodes. Add a cycle guard.
**Warning signs:** Edges pointing "up-and-backward"; a fixture where a merge's second parent sorts newer than the merge itself.

### Pitfall 2: Resync row-index reshuffle (breaks D-01 byte-stability)
**What goes wrong:** If row index is assigned as "position in the current topo sort" with newest = 0, adding a single new tip commit shifts every existing commit's `y` by one → the whole graph reshuffles, violating success criterion 5.
**Why it happens:** The row index is *relative to the current commit set*, but the commit set grows on every resync.
**How to avoid:** Make row indices **append-stable**. Concretely: persist each commit's row index; on resync, existing reachable rows keep their persisted `y`, and new commits are numbered **continuing from the persisted max** (root-anchored growth, since git only appends newer commits at tips). Never renumber existing rows. This is the literal mechanism behind D-01 "lock-and-append."
**Warning signs:** A resync snapshot test where an unchanged commit's `y` differs before vs after adding a tip commit.

### Pitfall 3: Hidden non-determinism in output collections
**What goes wrong:** Snapshot test flaps between runs even with identical input.
**Why it happens:** `Set`/`Map` in output serialize by insertion order; `indexOf(null)` vs "first available" differ; Map iteration over an externally-keyed structure.
**How to avoid:** Plain arrays, explicit final sorts (positions by `row,laneIdx`; edges by `childSha,parentIndex`), lowest-index-free lane reuse everywhere (Pattern 3).
**Warning signs:** `npm test` passes locally but the snapshot needs `-u` on CI or a second run.

### Pitfall 4: Octopus merge drops parents ≥ 3 (LAYOUT-06)
**What goes wrong:** Code assumes `parents[0]` (trunk) and `parents[1]` (merge) and silently ignores `parents[2..N]`, or crashes indexing.
**Why it happens:** Two-parent merges are the common case; octopus is an afterthought.
**How to avoid:** Iterate `parentShas[1..]` for merge lanes; assert `parentShas.length >= 1`; the 3-parent fixture must produce three incoming edges (criterion 3).
**Warning signs:** Octopus fixture yields fewer edges than parents; array-index `undefined` errors.

### Pitfall 5: Orphan bands interleave or crash (LAYOUT-07)
**What goes wrong:** A commit with no reserved lane and no in-set parent (an orphan root, or a `unreachable` fragment) either shares a lane with an unrelated component or throws.
**Why it happens:** The packer assumes every commit connects to the main history.
**How to avoid:** Union-find into weakly-connected components; lay out each in a disjoint lane range or separate row band (Pattern 4). Treat missing-parent SHAs as component boundaries, not errors.
**Warning signs:** Orphan fixture renders one band instead of two; a "reserved lane not found" throw on the orphan root.

### Pitfall 6: Missing-parent / cyclic fixture data
**What goes wrong:** Incremental sync windows (e.g., 2,000-commit cap) mean some parent SHAs are **not in the input set**; naive code throws or loops forever.
**Why it happens:** The input is a *slice* of history; boundary commits reference parents outside the slice. Corrupt fixtures could also introduce a cycle.
**How to avoid:** In topo sort and packing, `if (!bySha.has(parentSha)) continue;` — treat as a root/boundary. Guard the topo loop with a cycle check (`out.length !== commits.length → throw`).
**Warning signs:** Infinite loop / stack overflow on a large fixture; `undefined` when looking up a boundary parent.

### Pitfall 7: Prisma (or transitive React/Pixi) leaks into the pure engine
**What goes wrong:** `engine.ts` imports something that transitively pulls Prisma/React, breaking fixture-only testing and the LAYOUT-01 zero-import rule.
**Why it happens:** Convenience import of a shared helper that isn't framework-free.
**How to avoid:** Engine imports only from `types.ts`, `spacing.ts`, `version.ts`, `topo-sort.ts`. Prisma lives *only* in `persist.ts`. Enforce with the ESLint scoped override + import-graph test.
**Warning signs:** Engine unit test needs a DB or a jsdom global; the import-graph test flags a Pixi/React path.

## Code Examples

### Output DTO shape (framework-free — `types.ts`)
```typescript
// Source: derived from CONTEXT.md D-02/D-04 + CommitLayout schema
// [VERIFIED: prisma/schema.prisma model CommitLayout, src/lib/graph/types.ts]
export interface LayoutCommit {
  sha: string;
  committerDate: number;   // epoch ms; caller converts committedAt → number for stable compare
  parentShas: string[];    // ordered by parentIndex; [0] = first parent (trunk)
  unreachable: boolean;    // from Commit.unreachable (reachability.ts) — D-04
}

export interface LayoutInput {
  commits: LayoutCommit[];
  refs: { branches: { name: string; headSha: string; isDefault: boolean }[];
          tags: { name: string; targetSha: string }[] };
}

export interface Position { sha: string; laneIdx: number; row: number; unreachable: boolean; }
export interface Edge { childSha: string; parentSha: string; parentIndex: number; fromLane: number; toLane: number; }

export interface LayoutResult {
  positions: Position[];   // sorted by (row, laneIdx)
  edges: Edge[];           // sorted by (childSha, parentIndex)
  laneCount: number;       // max laneIdx + 1
}
```

### Version leaf (`version.ts`) — mirrors `classifier/version.ts`
```typescript
// Source: direct analog of src/lib/graph/classifier/version.ts (D-03)
// [VERIFIED: src/lib/graph/classifier/version.ts]
/**
 * Leaf module holding the layout schema version (LAYOUT-08, D-03).
 * engine.ts stamps it into results; persist.ts writes it to CommitLayout.
 * Bump to force a one-time full recompute — every row with
 * layoutVersion < LAYOUT_VERSION is treated as stale on read.
 */
export const LAYOUT_VERSION = 1;
```

### ESLint scoped override (`eslint.config.mjs`) — enforce LAYOUT-01
```javascript
// Source: adapts existing eslint.config.mjs flat-config style
// [VERIFIED: eslint.config.mjs]
{
  files: ["src/lib/graph/layout/**/*.ts"],
  ignores: ["src/lib/graph/layout/persist.ts"], // adapter may touch Prisma (not Pixi/React)
  rules: {
    "no-restricted-imports": ["error", {
      patterns: [
        { group: ["pixi.js", "@pixi/*", "pixi-viewport"], message: "LAYOUT-01: layout engine must not import Pixi." },
        { group: ["react", "react-dom", "react/*"], message: "LAYOUT-01: layout engine must not import React." },
      ],
    }],
  },
}
```
*(Pair with an import-graph assertion test — `no-framework.test.ts` — that statically reads the layout source files and asserts no `pixi`/`react` import string appears, so the rule can't be silently disabled.)*

### Node-environment test pragma
```typescript
// Source: matches src/lib/graph/sync/__tests__/reachability.test.ts
// [VERIFIED: codebase grep]
// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
// ... load fixture, run engine, expect(result).toMatchSnapshot();
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Library DAG layout (`d3-dag`) | Hand-rolled pvigier-style lane packer | v1.2 research (2026-04) | d3-dag rejected for freezing at scale (issue #68); locked decision |
| JSON `parents` array on Commit | Explicit `CommitParent` join table with `parentIndex` | Phase 16 | Enables first-parent trunk (`parentIndex=0`), octopus N>2, `WHERE parentSha` queries |
| `Commit.sha @id` | `@@id([repoId, sha])` composite | Phase 21 (FOUND-07) | Layout must key everything by `(repoId, sha)`; forks share history without silent-drop |

**Deprecated/outdated:**
- Any `createMany({skipDuplicates})` for bulk writes — the libsql adapter rejects it; use raw `INSERT OR IGNORE` (project fact since 16-02).
- Sorting the commit list by date as if it were topological — see Pitfall 1.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | `CommitLayout.x` and `laneIdx` are intended as (possibly-equal) grid axes; no new column needed for D-04 `unreachable` (read from `Commit.unreachable`). | Runtime State Inventory | Low — if the planner wants `unreachable` persisted *on* `CommitLayout`, a small additive `ALTER TABLE ADD COLUMN` migration is needed (additive, low-risk, follows 21-01 pattern). |
| A2 | Processing newest→oldest with parent-lane reservation is the cleanest fit; row index anchored append-stable to persisted max. | Patterns 1/2, Pitfall 2 | Low — oldest→newest also works; either way append-stability (Pitfall 2) is the real constraint, not the direction. |
| A3 | 2,000-commit cap means a plain-array topo sort (no heap) is fast enough; no perf tuning needed this phase. | Pattern 1 | Low — if a repo exceeds the cap noticeably, swap the ready-set for a binary heap; pure optimization, no API change. |
| A4 | Octopus edges may route straight-in (no fan curve) since curve routing is Phase 24's job. | Pattern 2 | Low — Claude's discretion per CONTEXT; only "no crash, N distinct edges" is required. |

**All algorithm-shape and pattern claims are `[CITED]` (pvigier blog) or `[VERIFIED]` (codebase/schema).** The four assumptions above are the only `[ASSUMED]` items and all are low-risk with clear fallbacks.

## Open Questions (RESOLVED)

1. **Persist `unreachable` on `CommitLayout`, or read from `Commit`?**
   - What we know: `Commit.unreachable` is already populated by `reachability.ts`; the output DTO can carry it via a join. CONTEXT D-04 requires the flag *in the output*, not necessarily in the table.
   - What's unclear: whether Phase 24 wants the flag denormalized onto `CommitLayout` for a single-table read.
   - Recommendation: **read from `Commit.unreachable`** (no migration). Revisit only if Phase 24's query pattern demands denormalization — then an additive column is trivial.
   - RESOLVED: Plans read `Commit.unreachable` in `persist.ts` — no `CommitLayout` column added, no migration. Matches the recommendation.

2. **`x` vs `laneIdx` semantics.**
   - What we know: schema has both `x` and `laneIdx` (ints).
   - What's unclear: whether `x` is meant to equal `laneIdx` (column grid) with `y` = row grid, or carry a distinct value.
   - Recommendation: treat `x = laneIdx` (column), `y = row`; document in the plan. No migration either way.
   - RESOLVED: Plans 23-03 and 23-04 treat `x = laneIdx` (column) and `y = row`; no migration. Matches the recommendation.

3. **Orphan band separation: lane-range offset vs vertical row gap?** (Claude's discretion, LAYOUT-07)
   - Recommendation: lane-range offset (bands occupy disjoint lane columns) keeps `y` append-stable per component; a vertical gap complicates row-index stability. Planner may choose; snapshot locks whichever is picked.
   - RESOLVED: Plan 23-03 Step B implements the lane-range-offset arrangement (disjoint lane columns per weakly-connected component). Matches the recommendation.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| TypeScript | Entire engine | ✓ | project 5.x | — |
| Vitest | Snapshot + fixture suite | ✓ | ^4.1.0 | — |
| Prisma Client + libsql | `persist.ts` + real-DB persist test | ✓ | ^7.4.1 / ^0.17.0 | — |
| ESLint | Zero-Pixi/React enforcement | ✓ | ^9 | import-graph assertion test (redundant guard) |

**Missing dependencies with no fallback:** none — every tool is already installed and used elsewhere in the project.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest ^4.1.0 |
| Config file | `vitest.config.ts` (`fileParallelism: false`, jsdom default; use `@vitest-environment node` per engine test) |
| Quick run command | `npx vitest run src/lib/graph/layout` |
| Full suite command | `npm test` |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| LAYOUT-01 | Module returns `{positions,edges,laneCount}`, zero Pixi/React imports | unit + import-graph | `npx vitest run src/lib/graph/layout/__tests__/no-framework` | ❌ Wave 0 |
| LAYOUT-02 | Byte-identical output for identical input | snapshot | `npx vitest run src/lib/graph/layout/__tests__/engine` | ❌ Wave 0 |
| LAYOUT-03 | Topo order with `(committerDate DESC, sha ASC)` tiebreak | unit | `npx vitest run src/lib/graph/layout/__tests__/engine -t "topo"` | ❌ Wave 0 |
| LAYOUT-04 | First parent shares child lane | unit (linear + single-merge fixture) | `npx vitest run src/lib/graph/layout/__tests__/engine -t "first-parent"` | ❌ Wave 0 |
| LAYOUT-05 | Closed lanes reused (minimal width) | unit (single-merge fixture asserts laneCount) | `npx vitest run src/lib/graph/layout/__tests__/engine -t "reuse"` | ❌ Wave 0 |
| LAYOUT-06 | 3-parent octopus, 3 edges, no crash | unit (octopus fixture) | `npx vitest run src/lib/graph/layout/__tests__/engine -t "octopus"` | ❌ Wave 0 |
| LAYOUT-07 | Orphan → separate weakly-connected bands | unit (orphan fixture) | `npx vitest run src/lib/graph/layout/__tests__/engine -t "orphan"` | ❌ Wave 0 |
| LAYOUT-08 | Persist + resync preserves positions | integration (real-DB, node env) | `npx vitest run src/lib/graph/layout/__tests__/persist` | ❌ Wave 0 |
| LAYOUT-09 | Fixtures: linear, single-merge, octopus, orphan, force-pushed | snapshot suite | `npx vitest run src/lib/graph/layout` | ❌ Wave 0 |

### Sampling Rate
- **Per task commit:** `npx vitest run src/lib/graph/layout`
- **Per wave merge:** `npm test` (full suite — was 290/290 green after Phase 21)
- **Phase gate:** Full suite green before `/gsd-verify-work`

### Wave 0 Gaps
- [ ] `src/__tests__/fixtures/layout/{linear,single-merge,octopus,orphan,force-pushed}.json` — the five LAYOUT-09 fixtures (also feed LAYOUT-02/06/07)
- [ ] `src/lib/graph/layout/__tests__/engine.test.ts` — unit + snapshot core (LAYOUT-02/03/04/05/06/07)
- [ ] `src/lib/graph/layout/__tests__/persist.test.ts` — lock-and-append / resync preservation (LAYOUT-08), real-DB fixture in Node env (pattern: `reachability.test.ts`)
- [ ] `src/lib/graph/layout/__tests__/no-framework.test.ts` — import-graph assertion (LAYOUT-01, criterion 4)
- [ ] `eslint.config.mjs` scoped `no-restricted-imports` override for `src/lib/graph/layout/**`
- [ ] Framework install: none — Vitest already present.

## Security Domain

> `security_enforcement` is enabled (absent from config = enabled). This is a pure-compute module operating on the app's own synced data in a single-user, local-first threat model — the attack surface is minimal but not zero.

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no | Engine has no auth surface; callers are already-authenticated server code |
| V3 Session Management | no | No sessions touched |
| V4 Access Control | no (indirect) | All rows keyed by `(repoId, sha)`; persistence must scope every query by `repoId` (already the project convention from FOUND-07) so a repo can't read/overwrite another's layout |
| V5 Input Validation | yes | Guard `parentShas.length >= 1`; treat missing-parent SHAs as boundaries; cycle guard in topo sort (see V-DoS below); no `eval`/dynamic import of input |
| V6 Cryptography | no | No crypto; no secrets |

### Known Threat Patterns for a pure DAG-layout engine

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Pathological / cyclic input → infinite loop or stack overflow | Denial of Service | Cycle guard (`out.length !== commits.length → throw`); iterative BFS/queue, not deep recursion (avoids stack overflow on 2,000+ chains) |
| Cross-repo write via unscoped query | Tampering / EoP | Every `persist.ts` read/write scoped by `repoId` (composite PK `@@id([repoId, commitSha])` enforces it) |
| Unbounded input (huge commit set) exhausting memory | Denial of Service | Upstream 2,000-commit sync cap already bounds input; engine allocates O(commits) — acceptable for single-user local |

**Net:** the only real engineering-security concern is the **cycle/recursion-depth guard** (also a correctness pitfall, #6) and **`repoId`-scoped persistence** (already the enforced project pattern). No new secrets, network, or auth surface is introduced.

## Sources

### Primary (HIGH confidence)
- `prisma/schema.prisma` — `model CommitLayout` (lines 508-518), `model Commit` (`unreachable` flag, composite PK), `model CommitParent` (`parentIndex`) — [VERIFIED]
- `src/lib/graph/classifier/version.ts` + `classifier.ts` re-export — the D-03 `LAYOUT_VERSION` template — [VERIFIED]
- `src/lib/graph/classifier/deterministic.ts` — `writeClassification` version-stamp pattern — [VERIFIED]
- `src/lib/graph/sync/reachability.ts` — source of `unreachable`; BFS-over-CommitParent pattern; `@vitest-environment node` test style — [VERIFIED]
- `src/lib/graph/sync/persist.ts` + `sync/__tests__/reachability.test.ts` — raw `INSERT OR IGNORE` bulk-write pattern, fixture-loading style — [VERIFIED]
- `src/lib/graph/types.ts` — framework-free DTO home — [VERIFIED]
- `vitest.config.ts`, `eslint.config.mjs`, `package.json` — test/lint/dep facts — [VERIFIED]
- `.planning/phases/23-gitgowen-layout-engine/23-CONTEXT.md` — locked decisions D-01…D-04 — [VERIFIED]

### Secondary (MEDIUM confidence)
- pvigier, "Commit Graph Drawing Algorithms" — the authoritative lane-packing reference this phase is named after — [CITED: pvigier.github.io/2019/05/06/commit-graph-drawing-algorithms.html]
- DoltHub, "Drawing a commit graph" (2024) — corroborating lane-assignment / leftmost-branch-child / merge-routing description — [CITED: dolthub.com/blog/2024-08-07-drawing-a-commit-graph]

### Tertiary (LOW confidence)
- None — all algorithm claims cross-checked against the pvigier reference or verified in the codebase.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — zero new deps; every tool verified in `package.json`
- Architecture: HIGH — module split + version/persist patterns are direct analogs of shipped Phase 16/21 code, verified in-repo
- Algorithm (topo sort + lane packing): HIGH — grounded in the named pvigier reference and cross-checked against DoltHub; correctness pitfalls (topo validity, append-stability, determinism) explicitly identified
- Pitfalls: HIGH — derived from the algorithm reference + project-specific facts (libsql, composite PK, 2,000-cap) verified in-repo

**Research date:** 2026-07-09
**Valid until:** 2026-08-08 (stable — hand-rolled algorithm on a frozen internal schema; no fast-moving external dependency)
