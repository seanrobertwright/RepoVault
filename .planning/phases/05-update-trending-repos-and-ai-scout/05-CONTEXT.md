# Phase 5: Update Trending Repos and AI Scout - Context

**Gathered:** 2026-03-16
**Status:** Ready for planning

<domain>
## Phase Boundary

Improve the trending repository discovery system and AI Scout chat. Better trending criteria (time windows, language filters, topic queries), improved fallback when Python AI agent is unavailable, richer scout chat context and responses, better recommendation personalization, and serendipitous discovery. The Python backend architecture stays as-is.

</domain>

<decisions>
## Implementation Decisions

### Trending Discovery Criteria
- Multiple time windows: Today, This week, This month — user-selectable
- Language filter dropdown/chips for filtering trending results (GitHub search API supports `language:` qualifier)
- Larger repo pool (50-100) with topic-based queries derived from user interests (e.g., 'machine-learning', 'web-framework')
- AI-ranked results by relevance to user interests (current behavior when Python agent works)

### AI Backend Strategy
- Keep Python backend at localhost:8010 as primary AI engine — no architecture change
- Improve fallback scoring algorithm: weight language match, topic overlap, star count, and recency (current fallback is basic keyword matching)
- Reduce timeout from 10 minutes to something sensible (Claude's discretion — likely 30-60 seconds)
- Auto-fallback to improved scorer when Python agent is unreachable

### Scout Chat Quality
- Better context passing: send conversation history, user's tags/collections, and repo descriptions to AI — not just flat repo names
- Improved response format: clearer repo cards, reasoning explanations, comparison tables when relevant
- Real-time GitHub search integration: when AI recommends repos, also search GitHub to find matches beyond user's collection
- Label results as "In your collection" vs "Discover on GitHub"
- Inline action buttons on suggestion cards: star, add to collection, compare
- Sessions remain as-is — no changes to session management

### Recommendation Personalization
- Full collection context: send all user repos (not just 20), including collections, tags, star/fork source
- Activity-weighted context: weight recently viewed/starred/compared repos higher
- Thumbs up/down feedback on each recommendation — store and use to refine future AI prompts
- Dismissable repos: users can dismiss from trending, filtered on future loads, resettable
- Serendipitous discovery: two sections — "For You" (interest-matched) and "Explore" (top trending regardless of match)

### Claude's Discretion
- Exact timeout value for Python agent (30-60s range)
- Trending refresh strategy (on page load vs cached with TTL — balance rate limits and freshness)
- Number of topic-based queries to run (balance API calls vs diversity)
- How to structure the AI prompt for better recommendations
- Activity tracking implementation details (what counts as "recently viewed")

</decisions>

<canonical_refs>
## Canonical References

No external specs — requirements are fully captured in decisions above.

### Existing Implementation
- `src/lib/github.ts` — `fetchTrendingRepos` (current simple query), `searchGitHubRepos` (available for scout search integration)
- `src/lib/scout-ai.ts` — `generateScoutResponse`, `generatePythonAgentResponse`, `generateFallbackResponse` (all need updates)
- `src/app/api/trending/route.ts` — trending API with Python agent call and 10-min timeout
- `src/components/scout/scout-chat.tsx` — scout chat UI with sessions
- `src/app/(dashboard)/trending/trending-client.tsx` — trending display with recommendation cards
- `src/components/trending/action-buttons.tsx` — existing inline action buttons (star/fork)

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `TrendingActionButtons` component: already has star/fork buttons with optimistic updates — extend for scout suggestion cards
- `searchGitHubRepos` in github.ts: existing function for searching GitHub — reuse for scout's real-time search
- `generateFallbackResponse` in scout-ai.ts: base to build improved scoring algorithm on
- Toast system and ConfirmDialog: available for feedback/dismiss UX
- Synthetic `github:` prefix IDs: established pattern for non-Prisma repos

### Established Patterns
- Optimistic updates with revert on failure (Phase 2) — apply to thumbs up/down and dismiss
- Rate limit tracking across components (Phase 3) — extend to new GitHub search calls
- `NormalizedRepo` interface: standard repo shape used across all components

### Integration Points
- `/api/trending/route.ts` — main endpoint to restructure for time windows, language filters, topic queries
- `scout-ai.ts` — needs richer context payload and improved fallback
- `trending-client.tsx` — needs UI for time window selector, language filter, "For You" vs "Explore" sections
- `scout-chat.tsx` — needs action buttons on suggestion cards and "In your collection" labels
- Prisma schema — may need new tables for recommendation feedback and dismissed repos

</code_context>

<specifics>
## Specific Ideas

- User specifically wants serendipitous discovery — repos outside their usual interests should be surfaced in a separate "Explore" section alongside the personalized "For You" section
- Thumbs up/down feedback should persist and inform future recommendations
- Dismissed repos should not reappear but dismissals should be resettable

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 05-update-trending-repos-and-ai-scout*
*Context gathered: 2026-03-16*
