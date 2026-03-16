---
phase: 05-update-trending-repos-and-ai-scout
plan: 01
subsystem: api
tags: [prisma, trending, scoring, github-api, feedback, cache]

# Dependency graph
requires:
  - phase: 04-polish-and-viewer-completion
    provides: existing trending page and viewer infrastructure
provides:
  - RecommendationFeedback and DismissedRepo Prisma models
  - fetchTrendingByTimeWindow with time/language/topic filters
  - calculateRelevanceScore multi-factor scoring with activity weighting
  - Two-section trending API (forYou/explore) with cache
  - Feedback POST/DELETE and Dismissed POST/DELETE/GET API routes
affects: [05-02, 05-03, 05-04]

# Tech tracking
tech-stack:
  added: []
  patterns: [server-side in-memory cache with TTL, multi-factor relevance scoring, activity-weighted personalization]

key-files:
  created:
    - src/app/api/feedback/route.ts
    - src/app/api/dismissed/route.ts
  modified:
    - prisma/schema.prisma
    - src/lib/github.ts
    - src/lib/scout-ai.ts
    - src/app/api/trending/route.ts

key-decisions:
  - "Used in-memory Map for trending cache with 5-minute TTL instead of Redis for simplicity"
  - "Kept old fetchTrendingRepos for backward compatibility while adding new fetchTrendingByTimeWindow"
  - "Prisma client regeneration needed after schema push (Rule 3 auto-fix)"

patterns-established:
  - "UserContext pattern: pass user repos, feedback, and recentlyViewed for personalized scoring"
  - "Two-section API response: forYou (personalized) + explore (general trending)"

requirements-completed: [TREND-04, TREND-05, TREND-06, TREND-07, TREND-08, TREND-09, TREND-10]

# Metrics
duration: 5min
completed: 2026-03-16
---

# Phase 05 Plan 01: Backend API Foundation Summary

**Two-section trending API with forYou/explore, multi-factor relevance scoring with activity weighting, feedback/dismiss persistence, and 45s agent timeout**

## Performance

- **Duration:** 5 min
- **Started:** 2026-03-16T18:09:03Z
- **Completed:** 2026-03-16T18:14:14Z
- **Tasks:** 2
- **Files modified:** 6

## Accomplishments
- Prisma schema extended with RecommendationFeedback and DismissedRepo models
- Trending API restructured to return forYou (personalized) and explore (general) sections with time window, language, and recentlyViewed filters
- Multi-factor calculateRelevanceScore function with language match, topic overlap, star count, recency, activity weighting, and feedback boost/penalty
- Feedback and dismissed CRUD API routes for recommendation persistence
- Server-side cache prevents redundant GitHub API calls within 5-minute window
- Python agent timeout reduced from 10 minutes to 45 seconds

## Task Commits

Each task was committed atomically:

1. **Task 1: Prisma schema + GitHub search functions + fallback scoring** - `1c1c5aa` (feat)
2. **Task 2: Trending API restructure + feedback/dismissed routes** - `78677d8` (feat)

## Files Created/Modified
- `prisma/schema.prisma` - Added RecommendationFeedback and DismissedRepo models with User relations
- `src/lib/github.ts` - Added fetchTrendingByTimeWindow with time window, language, and topic filters
- `src/lib/scout-ai.ts` - Added UserContext interface, calculateRelevanceScore with activity weighting, updated generateScoutResponse/generateFallbackResponse signatures
- `src/app/api/trending/route.ts` - Complete rewrite with forYou/explore response, cache, 45s timeout, dismissed filtering
- `src/app/api/feedback/route.ts` - POST/DELETE for recommendation thumbs up/down
- `src/app/api/dismissed/route.ts` - POST/DELETE/GET for dismissed repos

## Decisions Made
- Used in-memory Map for trending cache with 5-minute TTL instead of Redis for simplicity
- Kept old fetchTrendingRepos for backward compatibility while adding new fetchTrendingByTimeWindow
- Prisma client regeneration was needed after schema push (handled as Rule 3 auto-fix)

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Prisma client regeneration after schema push**
- **Found during:** Task 2 (Trending API restructure)
- **Issue:** After `prisma db push`, the generated Prisma client did not include the new models. Build failed with "Property 'dismissedRepo' does not exist on type 'PrismaClient'"
- **Fix:** Ran `npx prisma generate` to regenerate the client
- **Files modified:** src/generated/prisma/ (auto-generated)
- **Verification:** Build passes after regeneration
- **Committed in:** 78677d8 (Task 2 commit)

---

**Total deviations:** 1 auto-fixed (1 blocking)
**Impact on plan:** Standard Prisma workflow step. No scope creep.

## Issues Encountered
None beyond the Prisma client regeneration above.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- All API contracts in place for UI work in plans 02-04
- forYou/explore response shape ready for trending page redesign
- Feedback and dismissed routes ready for card action buttons
- calculateRelevanceScore available for fallback personalization

---
*Phase: 05-update-trending-repos-and-ai-scout*
*Completed: 2026-03-16*
