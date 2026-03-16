---
phase: 02-trending-inline-actions
plan: 03
subsystem: api, ui
tags: [github-api, compare, trending, nextjs, react]

requires:
  - phase: 02-01
    provides: GitHub API auth pattern, toast UI, confirm dialog
provides:
  - GET /api/github/repo endpoint for fetching single repo by fullName
  - Compare page ?add=owner/repo flow for trending cards
  - Synthetic github: prefix IDs for non-Prisma repos in comparison
affects: [compare, trending]

tech-stack:
  added: []
  patterns: [synthetic-id-prefix for non-Prisma entities, server-to-client prop drilling for searchParams]

key-files:
  created:
    - src/app/api/github/repo/route.ts
  modified:
    - src/app/(dashboard)/compare/page.tsx
    - src/app/(dashboard)/compare/compare-client.tsx

key-decisions:
  - "Used github: prefix synthetic IDs for non-Prisma repos to avoid collision with Prisma UUIDs"
  - "Server component extracts ?add= param and checks Prisma match before passing to client"
  - "Allow compare page to render with zero Prisma repos when addRepo is present"

patterns-established:
  - "Synthetic ID pattern: github:{owner/repo} for entities not in database"
  - "Server-side Prisma match check before client-side GitHub fetch to avoid unnecessary API calls"

requirements-completed: [TREND-03]

duration: 2min
completed: 2026-03-16
---

# Phase 02 Plan 03: Add to Compare Flow Summary

**GitHub repo fetch endpoint and compare page ?add= param handling for trending-to-compare navigation**

## Performance

- **Duration:** 2 min
- **Started:** 2026-03-16T02:08:15Z
- **Completed:** 2026-03-16T02:10:02Z
- **Tasks:** 1
- **Files modified:** 3

## Accomplishments
- Created /api/github/repo GET endpoint that fetches a single repo and shapes it as CompareRepoData
- Modified compare server page to extract ?add= searchParam and detect existing Prisma matches
- Added useEffect in CompareClient to auto-fetch and select trending repos on mount
- Handled edge case: empty vault with addRepo still renders compare page

## Task Commits

Each task was committed atomically:

1. **Task 1: Create GitHub repo fetch endpoint and wire comparison add-from-trending flow** - `405e52f` (feat)

## Files Created/Modified
- `src/app/api/github/repo/route.ts` - GET endpoint fetching single GitHub repo by fullName, returns CompareRepoData shape with synthetic ID
- `src/app/(dashboard)/compare/page.tsx` - Accepts searchParams, extracts ?add= param, checks Prisma match, passes addRepo/addRepoExistingId props
- `src/app/(dashboard)/compare/compare-client.tsx` - Stateful allRepos, useEffect for add-from-trending with Prisma-first and GitHub-fetch fallback

## Decisions Made
- Used `github:` prefix for synthetic IDs to distinguish non-Prisma repos from UUID-based Prisma repos
- Server component checks Prisma match first to avoid unnecessary client-side GitHub API call
- Modified empty-repos guard to allow compare page rendering when addRepo is present (Rule 2 - missing critical: user with no vault repos clicking "Add to Compare" from trending would see dead end)

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing Critical] Allow compare page with zero Prisma repos when addRepo is present**
- **Found during:** Task 1 (page.tsx modification)
- **Issue:** Original early return for `repos.length === 0` would block users with empty vaults from using trending add-to-compare
- **Fix:** Changed guard to `repos.length === 0 && !addRepo`
- **Files modified:** src/app/(dashboard)/compare/page.tsx
- **Verification:** TypeScript passes, logic correct
- **Committed in:** 405e52f (Task 1 commit)

---

**Total deviations:** 1 auto-fixed (1 missing critical)
**Impact on plan:** Essential for correctness when user has no vault repos. No scope creep.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Compare page now fully supports trending-to-compare navigation
- All TREND-03 requirements complete
- Phase 02 plans complete, ready for Phase 03

---
*Phase: 02-trending-inline-actions*
*Completed: 2026-03-16*
