---
phase: 03-embedded-github-views
plan: 01
subsystem: api
tags: [github-api, etag, caching, rest, rate-limit]

# Dependency graph
requires: []
provides:
  - "ETag-based GitHub API caching layer (cachedGitHubFetch)"
  - "Issues API route with PR filtering (/api/github/issues)"
  - "Pull Requests API route with merged state detection (/api/github/pulls)"
  - "Commits API route with pagination (/api/github/commits)"
affects: [03-embedded-github-views]

# Tech tracking
tech-stack:
  added: []
  patterns: [etag-conditional-requests, in-memory-cache-with-eviction]

key-files:
  created:
    - src/lib/github-cache.ts
    - src/app/api/github/issues/route.ts
    - src/app/api/github/pulls/route.ts
    - src/app/api/github/commits/route.ts
  modified: []

key-decisions:
  - "Used Map.forEach instead of for-of iteration to satisfy es2017 target without downlevelIteration"
  - "Cache key is the full URL including query string to avoid cross-contamination between pagination pages"
  - "Rate limit 403 re-thrown as 429 status to normalize error handling for consumers"

patterns-established:
  - "cachedGitHubFetch pattern: all new GitHub API routes use the shared caching utility"
  - "Consistent response shape: { items, hasMore, rateLimitRemaining, rateLimitReset }"

requirements-completed: [VIEW-07]

# Metrics
duration: 3min
completed: 2026-03-16
---

# Phase 3 Plan 1: GitHub API Caching & Data Routes Summary

**ETag caching layer with 5-minute staleness window and three API routes for Issues, Pull Requests, and Commits**

## Performance

- **Duration:** 3 min
- **Started:** 2026-03-16T12:01:17Z
- **Completed:** 2026-03-16T12:04:10Z
- **Tasks:** 2
- **Files modified:** 4

## Accomplishments
- ETag-based caching utility that serves fresh hits instantly and revalidates stale entries via 304 Not Modified (free API calls)
- Issues API route that filters out pull requests from GitHub's combined issues endpoint
- Pull Requests API route with computed mergedState field distinguishing open/merged/closed
- Commits API route with pagination support
- All routes return consistent { items, hasMore, rateLimitRemaining, rateLimitReset } shape

## Task Commits

Each task was committed atomically:

1. **Task 1: Create ETag caching utility** - `94f1ed0` (feat)
2. **Task 2: Create Issues, Pull Requests, and Commits API routes** - `3128c84` (feat)

## Files Created/Modified
- `src/lib/github-cache.ts` - ETag caching utility with cachedGitHubFetch and getRateLimitInfo exports
- `src/app/api/github/issues/route.ts` - Issues API with PR filtering and pagination
- `src/app/api/github/pulls/route.ts` - Pull Requests API with merged state detection
- `src/app/api/github/commits/route.ts` - Commits API with pagination

## Decisions Made
- Used Map.forEach instead of for-of to satisfy es2017 target without enabling downlevelIteration
- Cache key is the full URL including query params to correctly separate paginated results
- Rate limit 403 from GitHub re-thrown as 429 to normalize error codes for consumers

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Fixed getRateLimitInfo TypeScript narrowing error**
- **Found during:** Task 2 (type-check verification)
- **Issue:** TypeScript control flow analysis doesn't track assignments inside forEach closures, causing `lowest` to be typed as `never`
- **Fix:** Replaced CacheEntry reference pattern with primitive tracking variables (lowestRemaining, lowestReset, found)
- **Files modified:** src/lib/github-cache.ts
- **Verification:** `npx tsc --noEmit` passes cleanly
- **Committed in:** 3128c84 (Task 2 commit)

---

**Total deviations:** 1 auto-fixed (1 bug)
**Impact on plan:** Necessary for type correctness. No scope creep.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- All three API routes ready for consumption by viewer tab components
- Caching layer will protect rate limits as viewer tabs are built in subsequent plans

---
*Phase: 03-embedded-github-views*
*Completed: 2026-03-16*

## Self-Check: PASSED
- All 4 created files verified on disk
- Both task commits (94f1ed0, 3128c84) verified in git log
