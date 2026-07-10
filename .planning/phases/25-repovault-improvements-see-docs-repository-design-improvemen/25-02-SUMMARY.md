---
phase: 25-repovault-improvements-see-docs-repository-design-improvemen
plan: 02
subsystem: ui
tags: [react, nextjs, tailwind, dashboard, filters, typography]

# Dependency graph
requires:
  - phase: 25-repovault-improvements (Plan 01)
    provides: Light-glow default + Rajdhani sentence-case heading baseline that this plan's calmer title builds on
provides:
  - Neutral display-only dashboard summary strip (repos · starred · forked · owned · languages · ✦ AI matches) replacing the 7-box stat wall
  - Owned/Starred/Forked source filters + language filter relocated to the search row (filtering preserved, not orphaned)
  - De-glowed, calmer sentence-case dashboard page title
affects: [25-06 remaining page-title calming, future dashboard layout/UAT work]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Display-only summary strip: neutral --foreground/--muted-foreground tokens with 1px bg-border dividers; theme accent reserved for the ✦ mark and genuine warnings"
    - "Filter affordances relocated as neutral toggle chips + DropdownSelect in the search row, wired to the pre-existing activeFilters handlers"

key-files:
  created:
    - src/components/dashboard/stats-bar.test.tsx
  modified:
    - src/components/dashboard/stats-bar.tsx
    - src/app/(dashboard)/dashboard-client.tsx

key-decisions:
  - "Source toggles rendered as neutral mono chips mirroring the DropdownSelect trigger idiom (border-primary/30 bg-card/80); active state uses the theme accent (primary) — an interactive-affordance signal, distinct from D-05's ban on category-COUNT colors"
  - "Reused the existing DropdownSelect for the relocated language filter (consistent with SortDropdown) instead of a raw <select>"
  - "Kept the forks-behind warning on --destructive as a genuine warning, separate from the neutral counts"

patterns-established:
  - "Dashboard summary strip is display-only; all filter mutation lives in the search row"

requirements-completed: [D-03, D-05, D-01, D-02]

coverage:
  - id: D1
    description: "D-03/D-05: 7-box stat wall replaced by one neutral display-only summary strip (five counts + ✦ AI-matches link to /trending); no per-count category colors; forks-behind warning preserved"
    requirement: "D-03"
    verification:
      - kind: unit
        ref: "src/components/dashboard/stats-bar.test.tsx#StatsBar summary strip (D-03 / D-05)"
        status: pass
    human_judgment: false
  - id: D2
    description: "D-03: language + owned/starred/forked source filters relocated to the search row and still filter the grid (parity with the pre-strip behavior)"
    requirement: "D-03"
    verification:
      - kind: unit
        ref: "npm run type-check (handleToggle*/handleLanguageChange still referenced, wired to search-row controls)"
        status: pass
    human_judgment: true
    rationale: "Type-check proves the handlers are still wired (not dead), but that the relocated controls actually filter the grid end-to-end is a runtime/visual behavior best confirmed by human UAT on the dashboard."
  - id: D3
    description: "D-01/D-02: dashboard page title de-glowed (no inline textShadow), text-foreground, calmer text-2xl font-semibold sentence-case"
    requirement: "D-01"
    verification:
      - kind: manual_procedural
        ref: "Visual check: title reads as calm sentence-case sans with no glow"
        status: unknown
    human_judgment: true
    rationale: "Title glow removal and calmer weight/size are visual-aesthetic judgments requiring a human to confirm against the review 'Proposed' mockup."

# Metrics
duration: 7min
completed: 2026-07-10
status: complete
---

# Phase 25 Plan 02: Dashboard Summary Strip + Neutral Counts + Filter Relocation Summary

**Collapsed the seven-box dashboard stat wall into one neutral display-only summary strip (repos · starred · forked · owned · languages · ✦ AI matches), relocated the language + source filters to the search row so filtering stays live, and de-glowed the dashboard title.**

## Performance

- **Duration:** ~7 min
- **Completed:** 2026-07-10
- **Tasks:** 2 (Task 1 via TDD: RED → GREEN)
- **Files modified:** 3 (1 created, 2 modified)

## Accomplishments
- D-03: The repo grid now leads — the 7-equal-box stat wall is one quiet display-only strip; the AI-matches entry point is demoted to a right-aligned `<Link href="/trending">`.
- D-05: Dashboard category counts share one neutral treatment (Starred no longer red, Forked no longer a saturated accent); red/green reserved for the preserved forks-behind warning.
- D-03 (landmine avoided): the owned/starred/forked source toggles and language filter were relocated to the search row and remain wired to the existing `handleToggle*` / `handleLanguageChange` handlers — filtering is NOT orphaned by removing the stat cards.
- D-01/D-02: the dashboard `<h1>` drops its inline `textShadow` glow, switches `text-primary` → `text-foreground`, and calms from `text-3xl font-bold` to `text-2xl font-semibold`.

## Task Commits

1. **Task 1 (RED): failing render test for the neutral strip** - `36b1a8b` (test)
2. **Task 1 (GREEN): rewrite stats-bar into neutral display-only strip** - `62ffc01` (feat)
3. **Task 2: relocate filters to search row + de-glow title** - `3926add` (feat)

_Task 1 followed TDD (test → feat); no refactor commit needed._

## Files Created/Modified
- `src/components/dashboard/stats-bar.test.tsx` - New render coverage: five neutral counts, ✦ AI-matches link to /trending, display-only (no select/toggle buttons), neutral tokens, preserved forks-behind warning.
- `src/components/dashboard/stats-bar.tsx` - Rewritten from a 7-box grid (with per-card `--destructive`/`--ring`/`--chart-*` colors, inline `<select>`, and filter-toggle cards) into one flex summary strip with neutral tokens + 1px dividers; `StatsBarProps` trimmed to display props only.
- `src/app/(dashboard)/dashboard-client.tsx` - StatsBar call passes only display props; source toggles + language DropdownSelect relocated into the search row wired to existing handlers; `<h1>` de-glowed and restyled. Added `DropdownSelect` + `cn` imports.

## Decisions Made
- Source-filter toggles use the theme accent (`primary`) for their ACTIVE state — this is an interactive-affordance signal, not a category-count color, so it does not contradict D-05 (which targets the count display).
- Reused `DropdownSelect` (the same control `SortDropdown` renders) for the relocated language filter rather than reintroducing a raw `<select>`, keeping the search row visually consistent.

## Deviations from Plan

None - plan executed exactly as written. `StatsBarProps` was trimmed in Task 1 exactly as the plan's Task 2 caller update anticipated, so type-check went green only after Task 2 (as the plan foresaw).

## Issues Encountered
None.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Wave-1 sibling 25-06 (calm remaining page titles) can proceed on this baseline.
- Recommended human UAT (per plan verification / research A3): on the dashboard confirm the summary strip leads above the repo grid, the language + owned/starred/forked filters still filter from the search row, and the title reads as calm sentence-case sans with no glow.

## Self-Check: PASSED

All created/modified files present on disk; all three task commits (`36b1a8b`, `62ffc01`, `3926add`) present in git history.

---
*Phase: 25-repovault-improvements-see-docs-repository-design-improvemen*
*Completed: 2026-07-10*
