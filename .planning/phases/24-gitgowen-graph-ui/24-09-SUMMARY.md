---
phase: 24-gitgowen-graph-ui
plan: 09
subsystem: ui
tags: [pixi, layout-engine, sync, prisma, theme, rsc, gap-closure]

requires:
  - phase: 23-gitgowen-layout-engine
    provides: computeAndPersistLayout (Phase 23 GitGowen layout engine) + LAYOUT_VERSION
  - phase: 24-gitgowen-graph-ui
    provides: loadGraphData RSC seam, GraphToolbar, runSync after-sync trigger idiom (17-02), ThemeSwitcher/ThemeProvider
provides:
  - "Production wiring for the Phase 23 layout engine — after-sync trigger in runSync + lazy on-load backfill in loadGraphData (CommitLayout now populates automatically)"
  - "Theme control on the graph screen (reused ThemeSwitcher in GraphToolbar) driving the GRAPH-11 live canvas re-tint"
affects: [gsd-verify-work, 24-UAT re-test]

tech-stack:
  added: []
  patterns:
    - "Fire-and-forget after-sync side-effect: queueMicrotask + dynamic import + .catch, happy-path only (mirrors the 17-02 classifier trigger)"
    - "Lazy on-load backfill behind the ownership gate: count-gated (freshLayoutCount < commitCount) compute-before-read, try/catch degrade-to-empty"

key-files:
  created:
    - "src/app/(viewer)/[owner]/[repo]/graph/__tests__/graph-data.backfill.test.ts"
  modified:
    - "src/lib/graph/sync/index.ts"
    - "src/app/(viewer)/[owner]/[repo]/graph/graph-data.ts"
    - "src/lib/graph/sync/__tests__/orchestrator.test.ts"
    - "src/app/(viewer)/[owner]/[repo]/graph/__tests__/graph-data.test.ts"
    - "src/components/graph/GraphToolbar.tsx"
    - "src/components/graph/GraphToolbar.test.tsx"

key-decisions:
  - "Implemented BOTH GAP-1 seams: the after-sync trigger heals future syncs and the very-first graph view is covered by the lazy backfill; the backfill alone also self-heals the current DB state (Commit>0, CommitLayout=0)."
  - "Gated the backfill on `layoutVersion: LAYOUT_VERSION` in a single count so one predicate captures both the empty case and the stale-version case; skip when current to avoid per-load write churn."
  - "Reused the existing ThemeSwitcher unchanged — no new props, no sidebar rebuild, no theme-provider change; GraphToolbar's prop contract is untouched."

patterns-established:
  - "Layout compute is independent of classification — the two after-sync triggers are separate sibling queueMicrotasks whose order does not matter."

requirements-completed: [GRAPH-01, GRAPH-11]

coverage:
  - id: D1
    description: "runSync auto-triggers computeAndPersistLayout(repoId) on happy-path completion (not on staleness-skip or failure), fire-and-forget off the HTTP path"
    requirement: "GRAPH-01"
    verification:
      - kind: unit
        ref: "src/lib/graph/sync/__tests__/orchestrator.test.ts#auto-triggers computeAndPersistLayout(repoId) on happy-path completion (Plan 24-09)"
        status: pass
      - kind: unit
        ref: "src/lib/graph/sync/__tests__/orchestrator.test.ts#does NOT auto-trigger layout on the staleness-skip early return (Plan 24-09)"
        status: pass
    human_judgment: false
  - id: D2
    description: "loadGraphData backfills a missing/stale layout behind the ownership gate before reading commitLayout; no-op when already current"
    requirement: "GRAPH-01"
    verification:
      - kind: unit
        ref: "src/app/(viewer)/[owner]/[repo]/graph/__tests__/graph-data.test.ts#backfills a missing/stale layout ... BEFORE reading commitLayout, scoped to repo.id"
        status: pass
      - kind: unit
        ref: "src/app/(viewer)/[owner]/[repo]/graph/__tests__/graph-data.test.ts#is a strict no-op when the layout is already current"
        status: pass
      - kind: integration
        ref: "src/app/(viewer)/[owner]/[repo]/graph/__tests__/graph-data.backfill.test.ts#renders a non-empty graph for a synced repo with ZERO CommitLayout rows (backfill populates it)"
        status: pass
    human_judgment: false
  - id: D3
    description: "A synced repo with commits but ZERO CommitLayout rows renders a non-empty graph (positions.length === N) on graph load"
    requirement: "GRAPH-01"
    verification:
      - kind: integration
        ref: "src/app/(viewer)/[owner]/[repo]/graph/__tests__/graph-data.backfill.test.ts#renders a non-empty graph for a synced repo with ZERO CommitLayout rows (backfill populates it)"
        status: pass
    human_judgment: false
  - id: D4
    description: "The theme control (six ThemeSwitcher dots) is reachable from the graph toolbar and re-tints the live Pixi canvas (GRAPH-11)"
    requirement: "GRAPH-11"
    verification:
      - kind: unit
        ref: "src/components/graph/GraphToolbar.test.tsx#surfaces the theme control on the toolbar (GRAPH-11, Plan 24-09)"
        status: pass
      - kind: manual_procedural
        ref: "24-UAT A5 — open a synced repo graph, click a theme dot, observe the live canvas recolor"
        status: unknown
    human_judgment: true
    rationale: "The unit test proves the control renders; the actual live-canvas re-tint (Pixi recolor via CommitGraphPanel useTheme effect) is a visual behavior that needs human eyes in UAT."

duration: 20min
completed: 2026-07-10
status: complete
---

# Phase 24 Plan 09: Wire the layout engine into production + theme control on graph Summary

**Wired the Phase 23 GitGowen layout engine into the runtime (fire-and-forget after-sync trigger + lazy on-load backfill) so synced history actually renders, and surfaced the reused ThemeSwitcher on the graph toolbar for the GRAPH-11 live re-tint.**

## Performance

- **Duration:** ~20 min
- **Started:** 2026-07-10T11:18:00Z
- **Completed:** 2026-07-10T11:23:30Z
- **Tasks:** 2
- **Files modified:** 7 (1 created, 6 modified)

## Accomplishments
- **GAP 1 (BLOCKER) closed:** `computeAndPersistLayout` is now invoked from production. `runSync` fires it fire-and-forget on happy-path completion (sibling `queueMicrotask` to the 17-02 classifier trigger), and `loadGraphData` lazily backfills a missing/stale layout behind the ownership gate before reading `CommitLayout`. The current DB state (Commit>0, CommitLayout=0) self-heals on the next graph view.
- **GAP 2 (MAJOR) closed:** the reused `ThemeSwitcher` (six theme dots) now renders on the left of `GraphToolbar`, reachable from the full-page graph route, driving the live canvas re-tint (GRAPH-11).
- **Real-DB proof:** a seeded repo with 3 commits and ZERO `CommitLayout` rows, passed through the real `loadGraphData`, returns `positions.length === 3` and leaves `CommitLayout` populated (count === 3) — the exact sanity check the plan required.

## Task Commits

1. **Task 1: Wire computeAndPersistLayout into the runtime (after-sync trigger + lazy on-load backfill)** — `802ea50` (feat)
2. **Task 2: Surface the theme control on the graph screen (ThemeSwitcher in GraphToolbar)** — `f6999be` (feat)

## Files Created/Modified
- `src/lib/graph/sync/index.ts` — added the after-sync layout `queueMicrotask` trigger (dynamic import of `@/lib/graph/layout` → `computeAndPersistLayout(args.repoId)`, `.catch`-guarded) directly before the 17-02 classifier trigger; happy-path only.
- `src/app/(viewer)/[owner]/[repo]/graph/graph-data.ts` — value-import `computeAndPersistLayout`/`LAYOUT_VERSION`; after the ownership gate, count `commit` vs. fresh `commitLayout` rows and `await computeAndPersistLayout(repo.id)` (try/catch) when `commitCount > 0 && freshLayoutCount < commitCount`, before the `commitLayout.findMany` read.
- `src/lib/graph/sync/__tests__/orchestrator.test.ts` — mocked the layout barrel; +2 tests (fires on happy path with `"repo-1"`; not fired on staleness-skip).
- `src/app/(viewer)/[owner]/[repo]/graph/__tests__/graph-data.test.ts` — added `commit.count`/`commitLayout.count` mocks + layout-barrel mock; existing owned-repo test set current (2/2) and asserts no compute; +2 gate tests (backfill precedes `findMany` via `invocationCallOrder`; no-op when current).
- `src/app/(viewer)/[owner]/[repo]/graph/__tests__/graph-data.backfill.test.ts` — new real-DB test (node env, `seedRepo`/`cleanupUser`) proving non-empty positions + populated layout + idempotency.
- `src/components/graph/GraphToolbar.tsx` — imported and rendered `ThemeSwitcher` (left); container `justify-end` → `justify-between`; grouped Syncing pill/toggle/Refresh in a right-hand `flex` div. Prop contract unchanged.
- `src/components/graph/GraphToolbar.test.tsx` — added a `renderToolbar` helper wrapping in `ThemeProvider` (useTheme throws without it); updated the four existing tests (incl. `rerender` cases) and added a theme-control test asserting all six dots.

## Decisions Made
- Implemented both GAP-1 seams as the plan mandated — the after-sync trigger does not help repos already synced with no layout nor the first graph view, and the backfill alone would recompute on the load path for freshly-synced repos; together they cover every case with zero write churn when current.
- Single `layoutVersion: LAYOUT_VERSION` count predicate captures both the empty and stale-version cases.
- No layout logic re-implemented — the existing `computeAndPersistLayout` is called directly.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None. `tsc --noEmit` clean, eslint clean on all changed files, all targeted tests green on the first run.

## Verification

- `npx vitest run graph-data orchestrator GraphToolbar` — **38 passed / 6 files**, including the real-DB backfill test proving `positions.length === 3` and `CommitLayout` count === 3.
- `npx tsc --noEmit` — clean.
- `npx eslint` on `src/lib/graph/sync/index.ts`, `graph-data.ts`, `GraphToolbar.tsx`, `GraphToolbar.test.tsx` — clean.
- **CRITICAL sanity check (backfill):** exercised the real `loadGraphData` against a seeded repo with commits but zero `CommitLayout` rows; it returned non-empty `positions` (length 3) and populated `CommitLayout` (count 3), and a second load stayed at 3 with no duplication. The graph now renders synced history instead of "0 commits".

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- GAP 1 and GAP 2 are code-complete and unit/integration-proven. Ready for the `/gsd-verify-work` UAT re-test: (A) opening a synced repo graph should show dots/edges (not "0 commits"); (A5) clicking a theme dot on the toolbar should re-tint the live canvas — the one remaining human-judgment item (D4).

## Self-Check: PASSED

All created/modified files present on disk; both task commits (`802ea50`, `f6999be`) found in git history.

---
*Phase: 24-gitgowen-graph-ui*
*Completed: 2026-07-10*
