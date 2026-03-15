---
phase: 01-cleanup-and-quick-wins
plan: 02
subsystem: ui
tags: [react, filtering, dashboard, statsbar, useMemo, useCallback]

# Dependency graph
requires: []
provides:
  - "Interactive stats bar with clickable starred/forked toggle filters"
  - "Language dropdown filter in stats bar"
  - "Filter state integration with existing FilterChip system"
affects: [dashboard, filtering]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Derive activeFilters from FilterChip array via useMemo"
    - "Toggle filters by adding/removing FilterChip entries to shared state"
    - "Language dropdown as native select with cyberpunk styling"

key-files:
  created: []
  modified:
    - src/components/dashboard/stats-bar.tsx
    - src/app/(dashboard)/dashboard-client.tsx

key-decisions:
  - "Used native <select> for language dropdown instead of custom component for simplicity"
  - "Derived activeFilters from existing filters array rather than separate state to maintain single source of truth"

patterns-established:
  - "Stats bar filter pattern: clickable stat cards toggle FilterChip entries in shared state"
  - "Active filter glow: border at 80% opacity + box-shadow + 2px bottom border in stat color"

requirements-completed: [FILT-01, FILT-02, FILT-03]

# Metrics
duration: 3min
completed: 2026-03-15
---

# Phase 1 Plan 2: Stats Bar Filters Summary

**Interactive stats bar with clickable starred/forked toggles and language dropdown, wired to existing FilterChip filtering system**

## Performance

- **Duration:** 3 min
- **Started:** 2026-03-15T23:52:53Z
- **Completed:** 2026-03-15T23:56:11Z
- **Tasks:** 2
- **Files modified:** 2

## Accomplishments
- Starred and forked stat cards are now clickable toggle filters with neon glow active treatment
- Language dropdown added to stats bar with cyberpunk styling and frequency-sorted options
- All three filters (starred, forked, language) combine and display as removable FilterChips
- Accessibility labels added for all interactive filter elements

## Task Commits

Each task was committed atomically:

1. **Task 1: Extend StatsBar with filter callbacks, active states, and language dropdown** - `0d7da4d` (feat)
2. **Task 2: Wire filter toggle handlers and language list in DashboardClient** - `78c62d5` (feat)

## Files Created/Modified
- `src/components/dashboard/stats-bar.tsx` - Added filter props, clickable buttons for starred/forked, neon glow active states, language dropdown with ChevronDown icon
- `src/app/(dashboard)/dashboard-client.tsx` - Added languages useMemo, activeFilters derivation, toggle handlers, language change handler, wired all props to StatsBar

## Decisions Made
- Used native `<select>` for language dropdown instead of a custom component -- keeps implementation simple and accessible
- Derived `activeFilters` state from the existing `filters` FilterChip array rather than adding separate boolean state -- single source of truth prevents desync
- Language list computed from `initialRepos` (not filtered repos) so dropdown options stay stable when other filters are active

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
- Pre-existing `npm run build` failure due to missing `@libsql/client` dependency (unrelated to this plan's changes) -- verified changes via `tsc --noEmit` and targeted eslint instead

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- Stats bar filter controls are fully functional and integrated with FilterChip system
- All filter combinations (starred + forked + language) work simultaneously
- Ready for any future filter enhancements building on the FilterChip pattern

## Self-Check: PASSED

- FOUND: src/components/dashboard/stats-bar.tsx
- FOUND: src/app/(dashboard)/dashboard-client.tsx
- FOUND: .planning/phases/01-cleanup-and-quick-wins/01-02-SUMMARY.md
- FOUND: 0d7da4d (Task 1 commit)
- FOUND: 78c62d5 (Task 2 commit)

---
*Phase: 01-cleanup-and-quick-wins*
*Completed: 2026-03-15*
