# Phase 23: GitGowen Layout Engine - Pattern Map

**Mapped:** 2026-07-09
**Files analyzed:** 12 new/modified files
**Analogs found:** 11 / 12 (1 net-new algorithm with no in-repo analog)

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `src/lib/graph/layout/types.ts` | model (DTO leaf) | transform | `src/lib/graph/types.ts` | exact |
| `src/lib/graph/layout/spacing.ts` | config (leaf const) | transform | `src/lib/graph/classifier/version.ts` | role-match |
| `src/lib/graph/layout/version.ts` | config (leaf const) | transform | `src/lib/graph/classifier/version.ts` | exact |
| `src/lib/graph/layout/topo-sort.ts` | utility (pure algo) | transform | *(none — net-new algorithm)* | no analog |
| `src/lib/graph/layout/engine.ts` | service (pure compute) | transform | `src/lib/graph/sync/reachability.ts` (graph-walk shape only) | partial |
| `src/lib/graph/layout/persist.ts` | service (persistence adapter) | CRUD / batch | `src/lib/graph/sync/persist.ts` | exact |
| `src/lib/graph/layout/index.ts` | route (barrel re-export) | — | `src/lib/graph/classifier.ts` (version re-export) | exact |
| `src/lib/graph/layout/__tests__/engine.test.ts` | test (unit + snapshot) | transform | `src/lib/graph/sync/__tests__/reachability.test.ts` (node env + fixture load) | role-match |
| `src/lib/graph/layout/__tests__/persist.test.ts` | test (real-DB integration) | CRUD | `src/lib/graph/sync/__tests__/reachability.test.ts` | exact |
| `src/lib/graph/layout/__tests__/no-framework.test.ts` | test (import-graph assertion) | transform | *(no direct analog; static-source assertion)* | partial |
| `eslint.config.mjs` | config (modified) | — | `eslint.config.mjs` (add scoped override) | self |
| `src/__tests__/fixtures/layout/*.json` | test fixture | file-I/O | `src/__tests__/fixtures/sync/force-push.json` | role-match |

## Pattern Assignments

### `src/lib/graph/layout/version.ts` (leaf const)

**Analog:** `src/lib/graph/classifier/version.ts` (whole file, 14 lines — copy verbatim, rename)

The entire file is the template. Copy the structure exactly:
```typescript
// src/lib/graph/classifier/version.ts (lines 1-14)
/**
 * Leaf module holding the classifier schema version (COST-03, Pitfall 5).
 * ... [import-cycle rationale] ...
 * Bump this constant to force a full re-classify on the next run — every row
 * with `classifyingVersion < CLASSIFYING_VERSION` is re-selected as pending.
 */
export const CLASSIFYING_VERSION = 1;
```
New file becomes `export const LAYOUT_VERSION = 1;` with the doc comment rewritten for lock-and-append staleness (D-03). It must import nothing (dependency-free leaf) so `engine.ts` and `persist.ts` both import it without a cycle.

---

### `src/lib/graph/layout/index.ts` (barrel re-export)

**Analog:** `src/lib/graph/classifier.ts` (lines 34, 41-44)

The cycle-break re-export pattern, copy directly:
```typescript
// src/lib/graph/classifier.ts lines 34, 41-44
import { CLASSIFYING_VERSION } from "./classifier/version";
// ...
// Re-exported from the leaf module (./classifier/version) to break the
// import cycle ...
export { CLASSIFYING_VERSION };
```
`layout/index.ts` re-exports `LAYOUT_VERSION` from `./version` plus the public engine/persist API. Note: the classifier's re-export lives in the sibling file `src/lib/graph/classifier.ts`, NOT a `classifier/index.ts` (there is no barrel inside the dir). The research's `layout/index.ts` plays the same role — either location works; keep it a leaf re-export.

---

### `src/lib/graph/layout/types.ts` (framework-free DTO leaf)

**Analog:** `src/lib/graph/types.ts` (whole file)

**Header discipline to copy** (lines 1-3):
```typescript
// Shared DTOs for Phase 16+ graph / sync / layout / classifier.
// Keep this file framework-free (no Prisma, no React, no Pixi imports).
```
**Interface style** — plain exported interfaces, no decorators, no Prisma types (lines 5-33 show `GitHubCommit`, `GitHubBranch`, `GitHubTag`). The new `LayoutCommit`/`LayoutInput`/`Position`/`Edge`/`LayoutResult` DTOs (shapes given verbatim in RESEARCH.md § Code Examples lines 347-371) belong here. Reuse the existing `GitHubBranch`/`GitHubTag` field shapes as the basis for the `refs` sub-object.

**Custom error class convention** (lines 77-82) if the topo-sort cycle guard needs a named error:
```typescript
export class SyncAlreadyInFlightError extends Error {
  constructor(public existingJobId: string) {
    super(`Sync already in flight: job ${existingJobId}`);
    this.name = "SyncAlreadyInFlightError";
  }
}
```

---

### `src/lib/graph/layout/spacing.ts` (framework-free const leaf)

**Analog:** `src/lib/graph/classifier/version.ts` (same leaf-module shape as version.ts)

No Prisma/Pixi imports. Export plain data (e.g. `export const LAYOUT_SPACING = { columnWidth: N, rowHeight: N } as const;`). D-02a requires it be framework-free so Phase 24 imports it without pulling anything. Same zero-import discipline as `version.ts`.

---

### `src/lib/graph/layout/topo-sort.ts` + `engine.ts` (pure algorithm — NO in-repo analog)

**Analog:** None. This is the net-new pvigier lane-packer. Use the concrete reference implementations in RESEARCH.md:
- Topo sort: RESEARCH.md Pattern 1 (lines 175-215) — Kahn's algorithm, ready-set ordered `(committerDate DESC, sha ASC)`, `if (!bySha.has(p)) continue` boundary handling, cycle guard.
- Lane packer: RESEARCH.md Pattern 2 (lines 218-241) — `allocLane` lowest-index-free, first-parent continuation, octopus `parentShas[1..]`.
- Determinism rules: RESEARCH.md Pattern 3 (lines 243-250) — plain sorted arrays, no Set/Map in output.

**Only structural pattern to borrow from the codebase** is the BFS-frontier / graph-walk shape in `src/lib/graph/sync/reachability.ts` (lines 20-44) — an iterative queue with a `seen` Set, NOT recursion (avoids stack overflow on 2,000-commit chains; RESEARCH Pitfall 6 / Security V-DoS):
```typescript
// src/lib/graph/sync/reachability.ts lines 21-44 (iterative BFS shape)
const seen = new Set<string>([fromSha]);
const queue = [fromSha];
while (queue.length > 0) {
  const frontier = queue.splice(0, 500);
  // ... for each neighbor: if (!seen.has(x)) { seen.add(x); queue.push(x); }
}
```
Engine imports ONLY from `types.ts`, `spacing.ts`, `version.ts`, `topo-sort.ts` — never Prisma (Pitfall 7).

---

### `src/lib/graph/layout/persist.ts` (persistence adapter — CRUD/batch)

**Analog:** `src/lib/graph/sync/persist.ts` (whole file, exact match)

**Imports + Prisma-only-here convention** (lines 26-29):
```typescript
import { prisma } from "@/lib/prisma";
import type { GitHubCommit, GitHubBranch, GitHubTag } from "@/lib/graph/types";
const BATCH = 500;
```
persist.ts is the ONLY layout file allowed to import Prisma (Pitfall 7). Import `LAYOUT_VERSION` from `./version` and the pure engine from `./engine`.

**Raw `INSERT OR IGNORE` bulk-write pattern** (lines 81-137, 147-175) — libsql rejects `createMany({skipDuplicates})`, so build the SQL string and run in a chunked interactive `$transaction`:
```typescript
// src/lib/graph/sync/persist.ts lines 157-165
await prisma.$transaction(async (tx) => {
  if (commitRows.length > 0) {
    await tx.$executeRawUnsafe(buildCommitInsert(commitRows));
  }
  // ...
});
```
Reuse the `sqlQuote`/`sqlQuoteOrNull`/`sqlNumOrNull`/`sqlDate` escaping helpers (lines 36-47) verbatim for building `CommitLayout` INSERT rows.

**Version-stamp-on-write pattern** — mirror `src/lib/graph/classifier/deterministic.ts` `writeClassification` (lines 28-59): stamp `LAYOUT_VERSION` on every create/update path, never rely on the schema `@default(1)`:
```typescript
// deterministic.ts lines 44-47
// COST-03: stamp the current version so a re-classified ... is not re-pended.
classifyingVersion: CLASSIFYING_VERSION,
```
**Staleness-on-read partition** — mirror `src/lib/graph/classifier.ts` line 118 (`classifyingVersion: { lt: CLASSIFYING_VERSION }`): read existing `CommitLayout` rows, partition into fresh (`layoutVersion === LAYOUT_VERSION`) vs stale, recompute only stale ∪ new ∪ force-push range (D-01/D-03, RESEARCH Pattern 5).

**repoId scoping** — every query keyed/scoped by `repoId` per composite PK `@@id([repoId, commitSha])` (schema lines ~508-518, Security V4). `CommitLayout` columns: `x, y, laneIdx, layoutVersion` — write `x = laneIdx` (column), `y = row` per RESEARCH Open Question 2; `unreachable` is read from `Commit.unreachable`, NOT persisted on `CommitLayout` (no migration — RESEARCH A1/Open Q1).

---

### `src/lib/graph/layout/__tests__/engine.test.ts` + `persist.test.ts` (tests)

**Analog:** `src/lib/graph/sync/__tests__/reachability.test.ts` (exact for persist.test.ts; header/fixture-load for engine.test.ts)

**Node-env pragma + fixture load** (lines 1-23):
```typescript
// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
// ...
const FX = join(process.cwd(), "src", "__tests__", "fixtures", "sync");
const forcePush = JSON.parse(readFileSync(join(FX, "force-push.json"), "utf8")) as {...};
```
Point `FX` at `src/__tests__/fixtures/layout`. For `engine.test.ts`, after running the engine call `expect(result).toMatchSnapshot();` (RESEARCH § Code Examples lines 406-414) and commit `__snapshots__/`.

**Real-DB seed/teardown for persist.test.ts** (lines 5-7, 52-64):
```typescript
import { seedRepo, cleanupUser } from "@/__tests__/helpers/db";
// beforeAll: const seed = await seedRepo("layout"); userId/repoId = seed...
// afterAll: await cleanupUser(userId);
```
Available helpers in `src/__tests__/helpers/db.ts`: `ensureReady()`, `seedRepo(prefix)`, `cleanupUser(userId)`. Seed history with the same raw `INSERT OR IGNORE` loop shown in reachability.test.ts lines 34-49 (Commit + CommitParent rows). Assert lock-and-append: an unchanged reachable commit's `x/y/laneIdx` is byte-identical before vs after adding a tip commit (RESEARCH Pitfall 2 warning sign).

Note: `persist.test.ts` for sync (lines 1-45) shows the fully-mocked-Prisma alternative style, but D-01 resync preservation needs a real round-trip — use the reachability.test.ts real-DB style.

---

### `src/lib/graph/layout/__tests__/no-framework.test.ts` (import-graph assertion)

**Analog:** None direct. Static-source read + assert, redundant guard behind the ESLint rule.
Read each `layout/**/*.ts` source (except persist.ts) with `readFileSync` and assert no `pixi`/`react` import string appears (RESEARCH lines 403, § Code Examples). Uses the same `@vitest-environment node` + `readFileSync`/`join` header as the engine test.

---

### `eslint.config.mjs` (MODIFIED — add scoped override)

**Analog:** `eslint.config.mjs` itself (flat-config array, lines 5-32)

Insert a new config object into the `defineConfig([...])` array (after the rules downgrade block, line 21) following the existing flat-config object style. Concrete override given in RESEARCH § Code Examples lines 390-401:
```javascript
{
  files: ["src/lib/graph/layout/**/*.ts"],
  ignores: ["src/lib/graph/layout/persist.ts"], // adapter may touch Prisma
  rules: {
    "no-restricted-imports": ["error", {
      patterns: [
        { group: ["pixi.js", "@pixi/*", "pixi-viewport"], message: "LAYOUT-01: ... Pixi." },
        { group: ["react", "react-dom", "react/*"], message: "LAYOUT-01: ... React." },
      ],
    }],
  },
}
```

---

### `src/__tests__/fixtures/layout/*.json` (5 fixtures)

**Analog:** `src/__tests__/fixtures/sync/force-push.json` (structure referenced in reachability.test.ts lines 16-23)

The sync force-push fixture shape (`{ sha, parents: [{sha}] }[]`, `oldTipSha`, `newTipSha`, expected arrays) is the template. Layout fixtures need `committerDate` (epoch ms) and `unreachable` per commit (LayoutCommit shape). Five scenarios (LAYOUT-09): `linear`, `single-merge`, `octopus` (3-parent), `orphan` (2 WCCs), `force-pushed` (old tip → new tip, some unreachable).

## Shared Patterns

### Framework-free leaf discipline (LAYOUT-01)
**Source:** `src/lib/graph/types.ts` lines 1-3 header + `src/lib/graph/classifier/version.ts`
**Apply to:** `types.ts`, `spacing.ts`, `version.ts`, `topo-sort.ts`, `engine.ts` (all pure core files)
Keep the "no Prisma, no React, no Pixi imports" header comment; import only from other pure leaves.

### Version const + staleness invalidation (D-03)
**Source:** `src/lib/graph/classifier/version.ts` (const) + `src/lib/graph/classifier.ts` lines 44, 118 (re-export + `{ lt: VERSION }` read) + `deterministic.ts` lines 44-47 (stamp on write)
**Apply to:** `version.ts` (define), `index.ts` (re-export), `persist.ts` (stamp on write + `lt` staleness read)

### Raw INSERT OR IGNORE bulk persistence (libsql fact)
**Source:** `src/lib/graph/sync/persist.ts` lines 36-47 (escaping helpers), 81-137 (SQL builders), 157-165 (chunked interactive `$transaction`)
**Apply to:** `persist.ts` — `CommitLayout` writes. Never `createMany({skipDuplicates})`.

### Iterative graph walk (no recursion — DoS/stack guard)
**Source:** `src/lib/graph/sync/reachability.ts` lines 21-44
**Apply to:** `topo-sort.ts`, `engine.ts` (WCC union-find / lane walk) — queue + `seen` Set, never deep recursion on 2,000-commit chains.

### Node-env + fixture-driven test harness
**Source:** `src/lib/graph/sync/__tests__/reachability.test.ts` lines 1-23, 52-64
**Apply to:** all three `layout/__tests__/*.test.ts`. `// @vitest-environment node`, `readFileSync`+`join` fixture load, `seedRepo`/`cleanupUser` for real-DB tests.

### repoId-scoped persistence (V4 access control)
**Source:** composite PK `@@id([repoId, commitSha])` (schema) + every `where: { repoId }` in `persist.ts`/`reachability.ts`
**Apply to:** `persist.ts` — every read/write scoped by `repoId`.

## No Analog Found

| File | Role | Data Flow | Reason |
|------|------|-----------|--------|
| `src/lib/graph/layout/topo-sort.ts` | utility (pure algo) | transform | Deterministic Kahn topo sort is net-new; no existing topo sort in repo. Use RESEARCH Pattern 1 (lines 175-215). Borrow only the iterative-queue shape from `reachability.ts`. |
| `src/lib/graph/layout/engine.ts` (packing core) | service (pure compute) | transform | pvigier lane-packer is net-new (d3-dag rejected). Use RESEARCH Pattern 2 (lines 218-241). No in-repo lane-assignment analog. |
| `src/lib/graph/layout/__tests__/no-framework.test.ts` | test | transform | No existing import-graph assertion test; simple `readFileSync` + string-assert per RESEARCH line 403. |

## Metadata

**Analog search scope:** `src/lib/graph/{classifier,sync,layout}`, `src/lib/graph/*.ts`, `src/__tests__`, `prisma/schema.prisma`, `eslint.config.mjs`
**Files scanned:** version.ts, types.ts, deterministic.ts, classifier.ts, reachability.ts, persist.ts (sync), reachability.test.ts, persist.test.ts (sync), eslint.config.mjs, schema.prisma (CommitLayout), db.ts helper
**Pattern extraction date:** 2026-07-09
</content>
</invoke>
