---
phase: 24-gitgowen-graph-ui
plan: 02
subsystem: api
tags: [nextjs, prisma, settings, vitest, react, lucide-react]

# Dependency graph
requires:
  - phase: 16-data-layer-sync-foundation
    provides: "UserSettings.graphStalenessMs Int @default(300000) column + shouldAutoSync (auto-trigger.ts) 0==Never sentinel consumer"
provides:
  - "GET /api/settings/sync returns graphStalenessMs (300000 default)"
  - "PUT /api/settings/sync validates graphStalenessMs against preset allowlist [0,60000,300000,900000,3600000] and persists it user-scoped"
  - "GraphStalenessCard preset control (1m/5m/15m/1h/Never) on the Settings page"
  - "node-env vitest contract for the graphStalenessMs GET/PUT/401/400 paths"
affects: [gitgowen-graph-ui, graph-auto-sync, settings]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Preset-allowlist validate-or-400 block mirrored from aiDailyCapCents (else-if body.<field> !== undefined => 400)"
    - "node-env route test: vi.hoisted mocks for auth + prisma.userSettings.{findUnique,upsert}, handler imported after mocks"
    - "Settings preset card cloned from ForkFreshnessCard (optimistic PUT + 2s Saved flash + revert-on-error)"

key-files:
  created:
    - "src/app/api/settings/sync/__tests__/route.test.ts"
  modified:
    - "src/app/api/settings/sync/route.ts"
    - "src/app/(dashboard)/settings/settings-client.tsx"

key-decisions:
  - "Preset allowlist [0, 60000, 300000, 900000, 3600000] validated via .includes() inherently rejects negatives, non-integers, absurd magnitudes, and non-numeric input (T-24-02-01) — no separate range/integer checks needed"
  - "0 is a valid allowlisted preset (Never) — the shouldAutoSync consumer already honors the 0==Never sentinel"
  - "No migration: the graphStalenessMs column already exists in prisma/schema.prisma (@default(300000))"

patterns-established:
  - "SETTING-* fields ride the single /api/settings/sync GET/PUT endpoint (no per-field route), mirroring the existing aiDailyCapCents/forkStalenessThreshold idioms"

requirements-completed: [SETTING-02]

coverage:
  - id: D1
    description: "GET /api/settings/sync returns graphStalenessMs (300000 when the UserSettings row is unset; stored value otherwise)"
    requirement: "SETTING-02"
    verification:
      - kind: unit
        ref: "src/app/api/settings/sync/__tests__/route.test.ts#returns graphStalenessMs === 300000 when the row is null (default)"
        status: pass
      - kind: unit
        ref: "src/app/api/settings/sync/__tests__/route.test.ts#returns the stored graphStalenessMs when present"
        status: pass
    human_judgment: false
  - id: D2
    description: "PUT /api/settings/sync persists a valid preset (round-trip) and rejects negative/non-preset values with 400 before the upsert"
    requirement: "SETTING-02"
    verification:
      - kind: unit
        ref: "src/app/api/settings/sync/__tests__/route.test.ts#persists a valid preset and echoes it back (round-trip)"
        status: pass
      - kind: unit
        ref: "src/app/api/settings/sync/__tests__/route.test.ts#rejects a negative graphStalenessMs with 400 and never calls upsert"
        status: pass
      - kind: unit
        ref: "src/app/api/settings/sync/__tests__/route.test.ts#rejects a non-preset number with 400"
        status: pass
    human_judgment: false
  - id: D3
    description: "Both GET and PUT return 401 before any DB access when unauthenticated (T-24-02-03)"
    requirement: "SETTING-02"
    verification:
      - kind: unit
        ref: "src/app/api/settings/sync/__tests__/route.test.ts#returns 401 when no session (GET) + returns 401 when no session and never calls upsert (PUT)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Settings page renders a Graph Staleness preset card (1m/5m/15m/1h/Never) that loads/persists graphStalenessMs and defaults to 5 minutes; reload reflects the persisted value"
    requirement: "SETTING-02"
    verification:
      - kind: automated_ui
        ref: "npx tsc --noEmit (0 errors) + grep gate: GraphStalenessCard defs>=2, presets 60000/300000/900000/3600000 present, graphStalenessMs referenced"
        status: pass
    human_judgment: true
    rationale: "The visual card chrome and the browser round-trip (change preset -> reload -> persisted value shown) is UI/UX that automation only partially covers; conversational UAT confirms the rendered control and persistence."

# Metrics
duration: ~6min
completed: 2026-07-10
status: complete
---

# Phase 24 Plan 02: SETTING-02 graphStalenessMs Summary

**graphStalenessMs preset control (1m/5m/15m/1h/Never, default 5 min) wired into the existing /api/settings/sync GET/PUT with allowlist validation, a user-scoped upsert, a new node-env route test, and a GraphStalenessCard on the Settings page.**

## Performance

- **Duration:** ~6 min
- **Started:** 2026-07-10T10:32:39Z
- **Completed:** 2026-07-10T10:35:30Z
- **Tasks:** 2
- **Files modified:** 3 (1 created, 2 modified)

## Accomplishments
- `GET /api/settings/sync` now returns `graphStalenessMs` (300000 default when the UserSettings row is unset).
- `PUT /api/settings/sync` validates `graphStalenessMs` against the preset allowlist `[0, 60000, 300000, 900000, 3600000]` (rejecting negatives/non-integers/absurd magnitudes/non-numeric with HTTP 400 before the upsert) and echoes the stored value — the write stays scoped to `where: { userId: session.user.id }` behind the unchanged 401 auth guard.
- New node-env vitest `__tests__/route.test.ts` (dir created per PATTERNS Correction 5) covering GET default/stored, PUT round-trip, PUT 400 negative/non-preset, and GET/PUT 401 — 7/7 green.
- `GraphStalenessCard` preset select (Clock icon, 1m/5m/15m/1h/Never, default 5 min) cloned from `ForkFreshnessCard`, registered after it on the Settings page.

## Task Commits

Each task was committed atomically:

1. **Task 1 (RED): failing node-env test for graphStalenessMs contract** - `043225e` (test)
2. **Task 1 (GREEN): wire graphStalenessMs GET/PUT into sync-settings route** - `3c9795c` (feat)
3. **Task 2: add GraphStalenessCard preset control to Settings page** - `54b6e33` (feat)

**Plan metadata:** _(this commit)_ (docs: complete plan)

_Note: Task 1 is TDD — test (RED) then feat (GREEN)._

## Files Created/Modified
- `src/app/api/settings/sync/__tests__/route.test.ts` - New node-env vitest for the graphStalenessMs GET/PUT/401/400 contract.
- `src/app/api/settings/sync/route.ts` - GET returns `graphStalenessMs ?? 300000`; PUT gains `graphStalenessMs?: number` in the update type literal, an allowlist validate-or-400 block, and the field in the PUT response.
- `src/app/(dashboard)/settings/settings-client.tsx` - `GRAPH_STALENESS_OPTIONS` + `GraphStalenessCard` component; `Clock` added to the lucide-react import; card registered after `<ForkFreshnessCard />`.

## Decisions Made
- Preset allowlist `.includes()` is the single validation gate — it inherently rejects negatives, non-integers, absurd magnitudes, and non-numeric input, so no separate range/integer checks (or a `Number.isInteger` guard like aiDailyCapCents) were added.
- `0` (Never) is a first-class allowlisted preset; the server-side `shouldAutoSync` consumer already honors the `0 == Never` sentinel (Phase 16).
- No migration — `graphStalenessMs Int @default(300000)` already exists in `prisma/schema.prisma`.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None.

## User Setup Required
None - no external service configuration required.

## Threat Surface
No new security surface beyond the plan's `<threat_model>`. The three mitigate-disposition threats are covered: T-24-02-01 (allowlist tampering guard), T-24-02-02 (user-scoped upsert IDOR), T-24-02-03 (401 auth guard) — each asserted by the new node-env test.

## Next Phase Readiness
- SETTING-02 complete; the graph tab's auto-sync threshold is now user-configurable end to end.
- Fully disjoint from 24-01; Wave 1 parallel-safe. Next: 24-03.

## Self-Check: PASSED

- All 3 source files + SUMMARY.md exist on disk.
- All 4 commits (043225e, 3c9795c, 54b6e33, c91b7de) present in git log.
- Pre-existing unrelated working-tree changes (src/lib/auth.ts, knowledge/*, .agents/, .archon/, .codex/, docs/, daily/) were NOT staged — only this plan's 3 source files + 4 planning docs were committed.

---
*Phase: 24-gitgowen-graph-ui*
*Completed: 2026-07-10*
