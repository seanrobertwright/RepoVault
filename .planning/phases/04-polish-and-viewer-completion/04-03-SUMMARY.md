---
phase: 04-polish-and-viewer-completion
plan: 03
subsystem: ui
tags: [react, viewer, deduplication, adapter-pattern]

# Dependency graph
requires:
  - phase: 04-01
    provides: GitHubViewerPane with Management tab and github.dev button
provides:
  - GitHubViewerPane wired into All Repos, Collections, and Trending pages
  - Repo deduplication on All Repos page
  - Recommendation-to-RepoCardData adapter for trending repos
affects: []

# Tech tracking
tech-stack:
  added: []
  patterns: [recommendation-adapter, dedup-by-fullName, client-wrapper-for-server-pages]

key-files:
  created:
    - src/app/(dashboard)/collections/[id]/collection-detail-client.tsx
  modified:
    - src/app/(dashboard)/repos/all-repos-client.tsx
    - src/app/(dashboard)/trending/trending-client.tsx
    - src/app/(dashboard)/collections/[id]/page.tsx

key-decisions:
  - "Reused dedup pattern from dashboard-client (Plan 04-02) in All Repos page"
  - "Created CollectionDetailClient wrapper to add viewer state to server-rendered collection page"
  - "Used synthetic github: prefix IDs for trending repos to avoid Prisma UUID collisions"
  - "Added stopPropagation on both action buttons wrapper and external link in trending cards"

patterns-established:
  - "Client wrapper pattern: server component fetches data, client component handles interaction state"

requirements-completed: [VIEW-04, VIEW-05]

# Metrics
duration: 3min
completed: 2026-03-16
---

# Phase 04 Plan 03: Viewer Wiring for All Repos, Collections, and Trending Summary

**GitHubViewerPane wired into all remaining pages with dedup on All Repos and Recommendation adapter on Trending**

## Performance

- **Duration:** 3 min
- **Started:** 2026-03-16T14:02:28Z
- **Completed:** 2026-03-16T14:05:07Z
- **Tasks:** 2
- **Files modified:** 4

## Accomplishments
- GitHubViewerPane slides in when clicking any repo card on All Repos, Collections, or Trending pages
- All Repos page deduplicates repos appearing as both starred and forked, merging tags and keeping highest counts
- Trending page adapts Recommendation objects to RepoCardData with synthetic IDs, stopPropagation prevents viewer from opening when clicking action buttons or external links

## Task Commits

Each task was committed atomically:

1. **Task 1: Wire GitHubViewerPane into All Repos and Collections pages with dedup** - `76bddc8` (feat)
2. **Task 2: Wire GitHubViewerPane into Trending page with Recommendation-to-RepoCardData adapter** - `08a7af4` (feat)

## Files Created/Modified
- `src/app/(dashboard)/repos/all-repos-client.tsx` - Added viewer state, dedup function, GitHubViewerPane render
- `src/app/(dashboard)/collections/[id]/collection-detail-client.tsx` - New client wrapper with viewer support
- `src/app/(dashboard)/collections/[id]/page.tsx` - Simplified to delegate rendering to client component
- `src/app/(dashboard)/trending/trending-client.tsx` - Added adapter function, viewer state, card click handling, stopPropagation

## Decisions Made
- Reused deduplicateRepos pattern from dashboard-client (Plan 04-02) in All Repos page for consistency
- Created CollectionDetailClient as client wrapper since collection page.tsx is a server component that cannot hold useState
- Used synthetic `github:${fullName}` IDs for trending repos since they lack Prisma UUIDs
- Added stopPropagation on both the TrendingActionButtons wrapper div and the external link anchor to prevent viewer from opening on those clicks

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- All pages now support GitHubViewerPane - the viewer is accessible from Dashboard, All Repos, Collections, and Trending
- Phase 4 is now complete with all 3 plans executed

---
*Phase: 04-polish-and-viewer-completion*
*Completed: 2026-03-16*
