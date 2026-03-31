---
phase: 11-sorting-and-auto-github-sync
plan: 01
subsystem: ui
tags: [zustand, sorting, dropdown-menu, radix-ui, localstorage]

# Dependency graph
requires:
  - phase: 10-thegridcn-ui-refactor-and-theming
    provides: TheGridCN component library and theme tokens
provides:
  - SortDropdown reusable component with 5 sort options
  - sortRepos pure utility function
  - Zustand sortPreference persistence in localStorage
affects: [11-02-PLAN]

# Tech tracking
tech-stack:
  added: []
  patterns: [shared sort preference via Zustand persist, pure sort utility consumed by useMemo]

key-files:
  created:
    - src/lib/sort-repos.ts
    - src/components/dashboard/sort-dropdown.tsx
  modified:
    - src/stores/dashboard-store.ts
    - src/app/(dashboard)/dashboard-client.tsx
    - src/app/(dashboard)/repos/all-repos-client.tsx

key-decisions:
  - "SortDropdown placed next to SearchBar (not in header) for proximity to content"
  - "sortedRepos as separate useMemo after filteredRepos to keep filter and sort concerns decoupled"

patterns-established:
  - "Sort utility pattern: pure function returning new array, consumed via useMemo with sort preference dependency"
  - "Shared preference pattern: Zustand store read in each page component, single source of truth across pages"

# Metrics
duration: 5min
completed: 2026-03-24
---

# Phase 11 Plan 01: Sort Dropdown and Utility Summary

**Reusable SortDropdown with 5 options (A-Z, Z-A, Stars, Forks, Activity) wired into Dashboard and All Repos via Zustand-persisted preference**

## Performance

- **Duration:** 5 min
- **Started:** 2026-03-24T19:58:05Z
- **Completed:** 2026-03-24T20:03:20Z
- **Tasks:** 2
- **Files modified:** 5

## Accomplishments
- Created sortRepos pure utility supporting 5 sort modes with null-safe activity sorting
- Built SortDropdown component using DropdownMenuRadioGroup from existing UI library
- Extended Zustand dashboard store with sortPreference persisted in localStorage
- Wired sort into both Dashboard and All Repos pages with sortedRepos useMemo

## Task Commits

Each task was committed atomically:

1. **Task 1: Create SortDropdown component, sort utility, and extend Zustand store** - `b697e77` (feat)
2. **Task 2: Wire SortDropdown into Dashboard and All Repos pages** - `81e1379` (feat)

## Files Created/Modified
- `src/lib/sort-repos.ts` - Pure sort function with SortOption type and SORT_LABELS constant
- `src/components/dashboard/sort-dropdown.tsx` - Reusable dropdown with radio group for sort selection
- `src/stores/dashboard-store.ts` - Added sortPreference and setSortPreference to persisted store
- `src/app/(dashboard)/dashboard-client.tsx` - Integrated sort dropdown and sortedRepos memo
- `src/app/(dashboard)/repos/all-repos-client.tsx` - Integrated sort dropdown and sortedRepos memo

## Decisions Made
- SortDropdown placed in same row as SearchBar (right-aligned) for proximity to content being sorted
- sortedRepos as a separate useMemo after filteredRepos keeps filter and sort concerns cleanly decoupled
- Re-exported SortOption and SORT_LABELS from sort-dropdown.tsx for convenience imports

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
- Pre-existing build error with stale .next cache (ENOENT pages-manifest.json) resolved by cleaning .next directory
- Pre-existing TypeScript errors in settings/sync route and settings-client (unrelated to this plan)

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- Sort infrastructure ready for Plan 02 (Scout page sorting)
- SortDropdown component is reusable for any page needing sort controls
- sortRepos utility can be extended with additional sort options if needed

## Self-Check: PASSED

All 5 created/modified files verified present. Both task commits (b697e77, 81e1379) verified in git log.

---
*Phase: 11-sorting-and-auto-github-sync*
*Completed: 2026-03-24*
