---
phase: 23-gitgowen-layout-engine
plan: 04
subsystem: database
tags: [prisma, sqlite, libsql, layout, commit-graph, persistence, raw-sql]

# Dependency graph
requires:
  - phase: 23-gitgowen-layout-engine
    provides: pure layout() engine with optional frozen constraint, LAYOUT_VERSION leaf, LayoutInput/Position DTOs
  - phase: 16-graph-sync
    provides: Commit/CommitParent/Branch/GitTag tables, sync/persist.ts raw-SQL adapter template, Commit.unreachable reachability flag
provides:
  - computeAndPersistLayout(repoId) — the Prisma-backed persistence adapter for the layout engine
  - buildLayoutInput / readFrozenPositions helpers (repo-scoped DB reads → engine DTO + frozen map)
  - CommitLayout rows persisted with x=laneIdx, y=row, laneIdx, layoutVersion stamped explicitly
  - real-DB lock-and-append + staleness + repoId-scoping test proving resync stability
affects: [phase-24-graph-render, useGraphLayout, graph-viewport]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Persistence adapter is the single Prisma-touching seam (Pitfall 7) between a pure engine and a durable table"
    - "Lock-and-append: fresh-reachable rows freeze; stale/unreachable rows recompute — history never visually reshuffles"
    - "Explicit version stamping on every write (never the schema @default) so a version bump forces one clean recompute"
    - "Raw INSERT ... ON CONFLICT DO UPDATE upsert via $executeRawUnsafe (libsql rejects Prisma bulk skip-flag)"

key-files:
  created:
    - src/lib/graph/layout/persist.ts
    - src/lib/graph/layout/__tests__/persist.test.ts
  modified:
    - src/lib/graph/layout/index.ts

key-decisions:
  - "readFrozenPositions joins CommitLayout → Commit.unreachable in one query (via Prisma relation select) instead of taking a reachable-set param — keeps the helper self-contained with just repoId"
  - "Test seeds its own 5-commit history (trunk + branch) with raw INSERT OR IGNORE rather than depending on the force-pushed.json fixture — the fixture models reachability, not the linear+branch shape the lock-and-append assertion needs"
  - "Branch rows seeded via prisma.branch.create (not raw SQL) so Prisma-level @default(cuid())/@updatedAt are applied"

patterns-established:
  - "Frozen map is built ONLY from layoutVersion === LAYOUT_VERSION AND Commit.unreachable === false rows"
  - "Persist writes the full engine result each run; frozen commits round-trip byte-identically because the engine returns their positions unchanged"

requirements-completed: [LAYOUT-08]

coverage:
  - id: D1
    description: "computeAndPersistLayout reads repo-scoped commits/parents/refs, runs the engine, and upserts CommitLayout (x=laneIdx, y=row) stamping LAYOUT_VERSION"
    requirement: "LAYOUT-08"
    verification:
      - kind: integration
        ref: "src/lib/graph/layout/__tests__/persist.test.ts#persists deterministic grid positions stamping LAYOUT_VERSION, scoped by repoId"
        status: pass
    human_judgment: false
  - id: D2
    description: "Resync that appends a new tip preserves every existing reachable position byte-for-byte and places the new tip above the previous max row (lock-and-append, D-01)"
    requirement: "LAYOUT-08"
    verification:
      - kind: integration
        ref: "src/lib/graph/layout/__tests__/persist.test.ts#preserves every existing reachable position byte-for-byte when a new tip is appended (D-01)"
        status: pass
    human_judgment: false
  - id: D3
    description: "A stale-version row (layoutVersion < LAYOUT_VERSION) recomputes and re-stamps on the next run while frozen rows stay put (D-03)"
    requirement: "LAYOUT-08"
    verification:
      - kind: integration
        ref: "src/lib/graph/layout/__tests__/persist.test.ts#recomputes a stale-version row on the next run while frozen rows stay put (D-03)"
        status: pass
    human_judgment: false
  - id: D4
    description: "No CommitLayout row is written outside the scoped repoId (ASVS V4 / FOUND-07 composite PK isolation)"
    requirement: "LAYOUT-08"
    verification:
      - kind: integration
        ref: "src/lib/graph/layout/__tests__/persist.test.ts#never writes CommitLayout rows outside the scoped repoId (ASVS V4)"
        status: pass
    human_judgment: false

# Metrics
duration: 12min
completed: 2026-07-09
status: complete
---

# Phase 23 Plan 04: CommitLayout Persistence Adapter Summary

**computeAndPersistLayout(repoId) — the single Prisma-touching layout seam that freezes fresh-reachable positions, recomputes stale/unreachable ones, and upserts CommitLayout via raw ON CONFLICT SQL, proven byte-stable across resync by a real-DB test.**

## Performance

- **Duration:** ~12 min
- **Started:** 2026-07-09T10:29Z (after plan 23-03 metadata commit)
- **Completed:** 2026-07-09T10:36Z
- **Tasks:** 2
- **Files modified:** 3 (2 created, 1 modified)

## Accomplishments
- `persist.ts` — the only layout file importing Prisma (Pitfall 7): `buildLayoutInput` (repo-scoped Commit/CommitParent/Branch/GitTag → LayoutInput, unreachable read from Commit per D-04), `readFrozenPositions` (partitions CommitLayout into fresh-reachable-frozen vs stale/unreachable-recompute), and `computeAndPersistLayout` (runs the engine with the frozen constraint, upserts stamping LAYOUT_VERSION explicitly).
- Raw `INSERT ... ON CONFLICT("repoId","commitSha") DO UPDATE` upsert in 500-row chunked interactive `$transaction`s — no `createMany({skipDuplicates})` (libsql rejects it, project fact 16-02).
- Barrel export `computeAndPersistLayout` added to `index.ts` (persist.ts is the barrel's only Prisma re-export; already on the ESLint ignore list and excluded from `no-framework.test.ts`).
- Real-DB test proving the lock-and-append guarantee: every existing reachable x/y/laneIdx is byte-identical after appending a tip; new tips land above the max row; a manually-staled row recomputes to LAYOUT_VERSION while frozen rows stay put; all writes carry the seeded repoId.

## Task Commits

Each task was committed atomically:

1. **Task 1: CommitLayout persistence adapter with lock-and-append** - `9892fb0` (feat)
2. **Task 2: Real-DB resync preservation test** - `e5e60ea` (test)

**Plan metadata:** (this commit) (docs: complete plan)

## Files Created/Modified
- `src/lib/graph/layout/persist.ts` - Prisma-backed adapter: buildLayoutInput, readFrozenPositions, computeAndPersistLayout
- `src/lib/graph/layout/__tests__/persist.test.ts` - real-DB lock-and-append / staleness / repoId-scoping integration test
- `src/lib/graph/layout/index.ts` - added `export { computeAndPersistLayout } from "./persist"`

## Decisions Made
- **readFrozenPositions joins to Commit.unreachable in one query** (Prisma relation select) rather than accepting a reachable-set parameter — the helper stays self-contained with just `repoId` as the plan's indicative signature suggested, and freezing is correctly gated on both `layoutVersion === LAYOUT_VERSION` and `unreachable === false`.
- **Test seeds a bespoke 5-commit history** (linear trunk c1←c2←c3←c4 plus branch commit b1 off c2) with raw `INSERT OR IGNORE` instead of consuming `force-pushed.json`. That fixture is shaped for reachability reconciliation, not the linear+branch topology the byte-stability assertion exercises; a purpose-built seed makes the frozen-vs-append delta explicit.
- **Branch rows seeded via `prisma.branch.create`** (not raw SQL) because `id @default(cuid())` and `updatedAt @updatedAt` are Prisma-level, not DB-level defaults.

## Deviations from Plan

None - plan executed exactly as written. (One acceptance-criterion nuance: the word "skipDuplicates" had to be kept out of persist.ts entirely — including comments — so `grep -c skipDuplicates` returns 0; comments were phrased as "Prisma bulk skip-flag" instead. This is compliance with the stated criterion, not a deviation.)

## Issues Encountered
None. `npx tsc --noEmit` clean, `npx eslint src/lib/graph/layout` exits 0, `prisma/schema.prisma` unchanged (no migration — RESEARCH A1), and the full suite is green.

## Verification Results
- `npx vitest run src/lib/graph/layout/__tests__/persist.test.ts` — 4/4 pass (lock-and-append + staleness + repoId scoping).
- `npx vitest run src/lib/graph/layout/__tests__/no-framework.test.ts` — 7/7 pass (persist.ts excluded from the framework-free assertion; other files clean).
- `npx eslint src/lib/graph/layout` — exit 0.
- `npx tsc --noEmit` — exit 0.
- Full suite: **342 tests pass** (was 338 before this plan; +4 new), 67 files, zero regressions.
- `git diff prisma/schema.prisma` empty — no schema change, no migration.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- **Phase 23 (GitGowen layout engine) is complete** — all 4 plans landed. The layout subsystem now exposes a pure `layout()` engine and a durable `computeAndPersistLayout(repoId)` adapter through `@/lib/graph/layout`.
- Phase 24 (graph render) can consume persisted `CommitLayout` rows: `x`/`y`/`laneIdx` are raw grid integers (D-02) to be multiplied by `LAYOUT_SPACING` downstream; `unreachable` is on `Commit` for filtering without re-layout (D-04).
- Sync orchestration should call `computeAndPersistLayout(repoId)` after each sync completes so positions stay current; lock-and-append guarantees no visual reshuffle on incremental resync.

## Self-Check: PASSED

- FOUND: src/lib/graph/layout/persist.ts
- FOUND: src/lib/graph/layout/__tests__/persist.test.ts
- FOUND: .planning/phases/23-gitgowen-layout-engine/23-04-SUMMARY.md
- FOUND: commit 9892fb0 (Task 1)
- FOUND: commit e5e60ea (Task 2)
- FOUND: barrel export `computeAndPersistLayout` in index.ts

## Threat Flags

None — persist.ts introduces no new network endpoints, auth paths, or trust-boundary surface beyond the repoId-scoped DB access already covered by the plan's threat register (T-23-02 mitigated: every read/write scoped by repoId, asserted by the test).

---
*Phase: 23-gitgowen-layout-engine*
*Completed: 2026-07-09*
