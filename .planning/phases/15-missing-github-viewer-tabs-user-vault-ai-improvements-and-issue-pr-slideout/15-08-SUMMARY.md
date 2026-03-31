---
phase: 15-missing-github-viewer-tabs-user-vault-ai-improvements-and-issue-pr-slideout
plan: 08
subsystem: ui, api
tags: [trending, scout, ai, personalization, refinement, on-demand-refresh]

requires:
  - phase: 15-missing-github-viewer-tabs-user-vault-ai-improvements-and-issue-pr-slideout
    provides: existing trending and scout infrastructure from earlier plans
provides:
  - Personalized trending with personalScore and whyTrending signals
  - On-demand refresh with cache bypass for trending data
  - Personalized/All Trending sort toggle
  - Scout conversational refinement with accumulating more/less chips
  - /api/scout endpoint with deeper analysis signals
  - Refinement-aware chat messages API
affects: [trending, scout, ai-recommendations]

tech-stack:
  added: []
  patterns: [refinement-chip-pattern, personalization-scoring, cache-bypass-refresh]

key-files:
  created:
    - src/components/trending/trending-refresh.tsx
    - src/app/api/scout/route.ts
  modified:
    - src/app/api/trending/route.ts
    - src/app/(dashboard)/trending/trending-client.tsx
    - src/app/api/chat/[sessionId]/messages/route.ts
    - src/components/scout/scout-chat.tsx

key-decisions:
  - "personalScore computed from language overlap (3pts), topic overlap (3pts), community signals (2pts), recency (2pts)"
  - "whyTrending shows primary signal as short context tag (e.g., 'Trending in TypeScript', 'Matches your vault')"
  - "Refinements injected into AI prompt as additional context, not as separate API parameters"
  - "REFINEMENT_PRESETS provide quick category chips (Less frontend, More backend, More ML, etc.)"
  - "Active refinements bar with removable chips displayed below scout chat header"

patterns-established:
  - "Refinement chip pattern: type+signal tuple with accumulating state and removable UI chips"
  - "Cache bypass pattern: ?refresh=true deletes cache key before fetching fresh data"

duration: 8min
completed: 2026-03-25
---

# Phase 15 Plan 08: Trending & Scout Intelligence Summary

**Personalized trending with on-demand refresh, personalScore/whyTrending tags, and Scout conversational refinement with more/less signal chips**

## Performance

- **Duration:** 8 min
- **Started:** 2026-03-25T19:48:51Z
- **Completed:** 2026-03-25T19:57:16Z
- **Tasks:** 2
- **Files modified:** 6

## Accomplishments
- Trending API returns personalScore (0-10) and whyTrending context per repo based on user's vault
- On-demand refresh bypasses cache with ?refresh=true, visible timestamp via TrendingRefresh component
- Personalized/All Trending toggle lets users switch between personalized and raw trending order
- Scout supports conversational refinement with "More like this" and category chips (Less frontend, More backend, etc.)
- Active refinements bar shows accumulated filters as removable chips with clear-all option
- New /api/scout endpoint with deeper analysis signals (commit activity, community health, dependency overlap)

## Task Commits

Each task was committed atomically:

1. **Task 1: Enhanced Trending with personalization and on-demand refresh** - `eadf3ad` (feat)
2. **Task 2: Enhanced AI Scout with conversational refinement** - `5bf4da2` (feat)

## Files Created/Modified
- `src/app/api/trending/route.ts` - Added personalScore, whyTrending, sort mode, refresh bypass
- `src/app/(dashboard)/trending/trending-client.tsx` - Personalized toggle, refresh component, why-trending tags
- `src/components/trending/trending-refresh.tsx` - On-demand refresh button with animated spinner and timestamp
- `src/app/api/scout/route.ts` - New endpoint with refinement and deeper analysis support
- `src/app/api/chat/[sessionId]/messages/route.ts` - Accept refinements array, inject into AI prompts
- `src/components/scout/scout-chat.tsx` - Active refinements bar, refinement chips per suggestion, clear all

## Decisions Made
- personalScore uses weighted scoring: language overlap (3pts), topic overlap (3pts), community signals (2pts), recency (2pts) -- max 10
- whyTrending picks the primary signal as a short tag for display (first matching signal wins)
- Refinements are injected into the AI prompt as contextual text rather than structured API parameters -- works with both Python agent and fallback scoring
- REFINEMENT_PRESETS are hardcoded category chips for common refinements (Less frontend, More backend, etc.)
- Active refinements bar sits below the chat header, above the messages area

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Trending and Scout intelligence enhanced, ready for Phase 15 Plan 09
- All TypeScript checks pass, build succeeds

---
*Phase: 15-missing-github-viewer-tabs-user-vault-ai-improvements-and-issue-pr-slideout*
*Completed: 2026-03-25*
