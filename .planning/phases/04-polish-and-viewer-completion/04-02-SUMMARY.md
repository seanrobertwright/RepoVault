---
phase: 04-polish-and-viewer-completion
plan: 02
subsystem: ui
tags: [next.js, useSearchParams, url-persistence, deduplication, suspense]

# Dependency graph
requires:
  - phase: 01-cleanup-and-quick-wins
    provides: Dashboard filter chips and toggle functions
provides:
  - URL-synced filter state for dashboard (bookmarkable/shareable filtered views)
  - Repo deduplication merging starred+forked into single cards
  - Suspense boundary on dashboard page for useSearchParams
  - Combined source badge for deduplicated repos
affects: [04-polish-and-viewer-completion]

# Tech tracking
tech-stack:
  added: []
  patterns: [URL filter serialization with useSearchParams/router.push, repo deduplication by fullName]

key-files:
  created: []
  modified:
    - src/app/(dashboard)/dashboard-client.tsx
    - src/app/(dashboard)/page.tsx
    - src/components/dashboard/repo-card.tsx

key-decisions:
  - "Used useSearchParams + router.push for URL sync instead of shallow routing to ensure proper history entries"
  - "Dedup merges by fullName keeping highest star/fork counts and union of tags"
  - "Source 'both' repos match either starred or forked source filter for inclusive filtering"

patterns-established:
  - "URL filter pattern: parseFiltersFromURL reads on mount, serializeFiltersToURL writes on change"
  - "isInitialMount ref guard to prevent pushing URL on first render"

requirements-completed: [FILT-04]

# Metrics
duration: 2min
completed: 2026-03-16
---

# Phase 4 Plan 2: Dashboard URL Filter Persistence Summary

**URL-synced dashboard filters with bookmarkable/shareable views, browser history support, and starred+forked repo deduplication**

## Performance

- **Duration:** 2 min
- **Started:** 2026-03-16T13:56:22Z
- **Completed:** 2026-03-16T13:58:31Z
- **Tasks:** 2
- **Files modified:** 3

## Accomplishments
- Dashboard filters serialize to URL query params (starred, forked, language, tags, q) and restore on mount
- Each filter change pushes a browser history entry so back button undoes filter changes
- Repos appearing as both starred and forked are deduplicated into single cards with combined badge
- Empty filtered state shows clear messaging with active chips visible for clearing

## Task Commits

Each task was committed atomically:

1. **Task 1: Add URL filter sync and dedup to dashboard-client.tsx** - `412753f` (feat)
2. **Task 2: Add Suspense boundary to page.tsx and combined source badge to repo-card.tsx** - `fe745a7` (feat)

## Files Created/Modified
- `src/app/(dashboard)/dashboard-client.tsx` - URL parsing/serialization functions, dedup logic, useEffect URL sync, empty state
- `src/app/(dashboard)/page.tsx` - Suspense boundary wrapping DashboardClient for useSearchParams
- `src/components/dashboard/repo-card.tsx` - "both" entry in sourceConfig with dual Star+GitFork icons

## Decisions Made
- Used useSearchParams + router.push for URL sync to ensure each filter change creates a browser history entry
- Dedup merges repos by fullName, keeping highest star/fork counts and union of tags
- Source "both" repos match either starred or forked source filter for inclusive filtering
- isInitialMount ref guard prevents pushing URL that was just read on mount

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- URL filter persistence complete, ready for plan 04-03 (viewer wiring to other pages)
- No blockers

## Self-Check: PASSED

- All 3 modified files exist on disk
- Commit 412753f (Task 1) found in git log
- Commit fe745a7 (Task 2) found in git log

---
*Phase: 04-polish-and-viewer-completion*
*Completed: 2026-03-16*
