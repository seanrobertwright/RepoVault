# Phase 5: Update Trending Repos and AI Scout - Research

**Researched:** 2026-03-16
**Domain:** GitHub Search API, AI recommendation scoring, Next.js API routes, React UI patterns
**Confidence:** HIGH

## Summary

Phase 5 enhances the trending repository discovery and AI Scout chat systems. The existing codebase has a solid foundation: `fetchTrendingRepos` uses GitHub Search API with a 7-day window, the Python AI Agent at localhost:8010 handles ranking (with a basic keyword fallback), and the Scout chat does multi-query GitHub searches with suggestion cards. The changes are primarily about enriching these existing patterns -- not introducing new frameworks.

The main technical concerns are: (1) GitHub Search API rate limits (30 requests/minute for authenticated users on the search endpoint), (2) new Prisma schema tables for feedback/dismissals, and (3) restructuring the trending API response to support "For You" vs "Explore" sections with time window and language filter parameters. All changes use existing stack (Next.js 16, React 19, Prisma 7, Tailwind 4, SQLite).

**Primary recommendation:** Break work into backend-first (API + schema), then UI layers. Rate limit management is the critical constraint since every new feature (topic queries, time windows, language filters) multiplies GitHub API calls.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- Multiple time windows: Today, This week, This month -- user-selectable
- Language filter dropdown/chips for filtering trending results (GitHub search API supports `language:` qualifier)
- Larger repo pool (50-100) with topic-based queries derived from user interests
- AI-ranked results by relevance to user interests (current behavior when Python agent works)
- Keep Python backend at localhost:8010 as primary AI engine -- no architecture change
- Improve fallback scoring algorithm: weight language match, topic overlap, star count, and recency (current fallback is basic keyword matching)
- Reduce timeout from 10 minutes to something sensible (Claude's discretion -- likely 30-60 seconds)
- Auto-fallback to improved scorer when Python agent is unreachable
- Better context passing: send conversation history, user's tags/collections, and repo descriptions to AI -- not just flat repo names
- Improved response format: clearer repo cards, reasoning explanations, comparison tables when relevant
- Real-time GitHub search integration: when AI recommends repos, also search GitHub to find matches beyond user's collection
- Label results as "In your collection" vs "Discover on GitHub"
- Inline action buttons on suggestion cards: star, add to collection, compare
- Sessions remain as-is -- no changes to session management
- Full collection context: send all user repos (not just 20), including collections, tags, star/fork source
- Activity-weighted context: weight recently viewed/starred/compared repos higher
- Thumbs up/down feedback on each recommendation -- store and use to refine future AI prompts
- Dismissable repos: users can dismiss from trending, filtered on future loads, resettable
- Serendipitous discovery: two sections -- "For You" (interest-matched) and "Explore" (top trending regardless of match)

### Claude's Discretion
- Exact timeout value for Python agent (30-60s range)
- Trending refresh strategy (on page load vs cached with TTL -- balance rate limits and freshness)
- Number of topic-based queries to run (balance API calls vs diversity)
- How to structure the AI prompt for better recommendations
- Activity tracking implementation details (what counts as "recently viewed")

### Deferred Ideas (OUT OF SCOPE)
None -- discussion stayed within phase scope
</user_constraints>

## Standard Stack

### Core (Already in Project)
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Next.js | 16.1.6 | App router, API routes | Already in use |
| React | 19.2.3 | UI components | Already in use |
| Prisma | 7.4.1 | ORM, SQLite | Already in use |
| Tailwind | 4.2.1 | Styling | Already in use |
| lucide-react | 0.575.0 | Icons | Already in use |

### No New Dependencies Required
This phase extends existing functionality. No new npm packages needed. All features are implementable with the current stack:
- GitHub Search API qualifiers for filtering (server-side string construction)
- Prisma schema additions for feedback/dismissals
- React state management for UI filters (already using useState/useCallback patterns)
- URL search params for filter persistence (pattern from Phase 4)

## Architecture Patterns

### Recommended Project Structure Changes
```
prisma/
  schema.prisma              # Add RecommendationFeedback + DismissedRepo models
src/
  lib/
    github.ts                # Add fetchTrendingByTimeWindow, fetchTrendingByTopic
    scout-ai.ts              # Enhance fallback scoring, improve context building
  app/
    api/
      trending/
        route.ts             # Restructure for time windows, language, "For You" + "Explore"
      feedback/
        route.ts             # NEW: thumbs up/down on recommendations
      dismissed/
        route.ts             # NEW: dismiss/restore trending repos
      chat/
        [sessionId]/
          messages/
            route.ts         # Enhance context passed to scout
  components/
    trending/
      trending-filters.tsx   # NEW: time window selector + language filter
      action-buttons.tsx     # Extend with thumbs up/down
    scout/
      repo-suggestion-card.tsx  # Add "In your collection" label, action buttons
```

### Pattern 1: GitHub Search API Query Construction
**What:** Build parameterized search queries using GitHub qualifiers
**When to use:** All trending and scout search calls
**Example:**
```typescript
// Source: https://docs.github.com/en/rest/search/search
// GitHub Search API supports these qualifiers:
// - created:>YYYY-MM-DD (time window)
// - language:typescript (language filter)
// - topic:machine-learning (topic filter)
// - stars:>100 (popularity filter)
// - sort=stars&order=desc (sorting)

function buildTrendingQuery(options: {
  timeWindow: 'day' | 'week' | 'month';
  language?: string;
  topic?: string;
}): string {
  const date = new Date();
  const daysBack = { day: 1, week: 7, month: 30 }[options.timeWindow];
  date.setDate(date.getDate() - daysBack);
  const dateStr = date.toISOString().split('T')[0];

  let query = `created:>${dateStr}`;
  if (options.language) query += ` language:${options.language}`;
  if (options.topic) query += ` topic:${options.topic}`;

  return query;
}
```

### Pattern 2: Two-Section Trending Response
**What:** Return "For You" (personalized) and "Explore" (general trending) as separate arrays
**When to use:** Trending API response restructuring
**Example:**
```typescript
// Response shape for trending endpoint
interface TrendingResponse {
  forYou: Array<Recommendation & { reason: string }>;
  explore: Array<NormalizedRepo>;
  filters: {
    timeWindow: 'day' | 'week' | 'month';
    language: string | null;
  };
  meta: {
    source: 'ai-agent' | 'fallback';
    cachedAt?: string;
  };
}
```

### Pattern 3: Improved Fallback Scoring
**What:** Multi-factor scoring when Python agent is unavailable
**When to use:** Auto-fallback in trending and scout
**Example:**
```typescript
function calculateRelevanceScore(repo: NormalizedRepo, userContext: UserContext): number {
  let score = 0;

  // Language match (0-3 points)
  const userLangs = userContext.repos.map(r => r.language).filter(Boolean);
  if (repo.language && userLangs.includes(repo.language)) score += 3;

  // Topic overlap (0-4 points)
  const userTopics = new Set(userContext.repos.flatMap(r => r.tags));
  const overlap = repo.topics.filter(t => userTopics.has(t)).length;
  score += Math.min(overlap * 2, 4);

  // Star count (0-2 points, log scale)
  if (repo.stargazersCount > 1000) score += 2;
  else if (repo.stargazersCount > 100) score += 1;

  // Recency (0-1 point)
  if (repo.lastActivityAt) {
    const daysSinceActivity = (Date.now() - repo.lastActivityAt.getTime()) / 86400000;
    if (daysSinceActivity < 7) score += 1;
  }

  return score;
}
```

### Pattern 4: Optimistic Feedback with Prisma Persistence
**What:** Thumbs up/down stored in Prisma, used to filter/boost future results
**When to use:** Recommendation feedback and dismiss features
**Example:**
```typescript
// Prisma schema additions
// model RecommendationFeedback {
//   id        String   @id @default(cuid())
//   userId    String
//   repoFullName String
//   feedback  String   // "up" | "down"
//   user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
//   createdAt DateTime @default(now())
//   @@unique([userId, repoFullName])
// }
//
// model DismissedRepo {
//   id        String   @id @default(cuid())
//   userId    String
//   repoFullName String
//   user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
//   createdAt DateTime @default(now())
//   @@unique([userId, repoFullName])
// }
```

### Anti-Patterns to Avoid
- **Fetching all user repos in every trending request:** Use Prisma `select` to only fetch needed fields (fullName, language, tags). Even with "all repos", select minimal columns.
- **Running topic queries sequentially:** Use `Promise.allSettled` for parallel GitHub API calls, but limit concurrency to avoid rate limits.
- **Storing trending repo data in Prisma:** Trending repos are ephemeral GitHub data. Only store feedback/dismissal references by `fullName`, not full repo records.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| GitHub search rate limiting | Custom rate limit counter | Track `x-ratelimit-remaining` from response headers (already done in `githubFetch`) | GitHub returns rate limit info on every response |
| URL state for filters | Custom URL parsing | `useSearchParams` + `router.push` (established in Phase 4) | Browser history integration, bookmarkable |
| Optimistic UI updates | Custom state management | useState with revert pattern (established in Phase 2) | Already proven in star/fork buttons |
| Debounced filter changes | Custom debounce | Native `setTimeout` with cleanup in useEffect | No lodash needed for simple debounce |

## Common Pitfalls

### Pitfall 1: GitHub Search API Rate Limits
**What goes wrong:** Search API has a separate, lower rate limit (30 requests/minute) compared to the REST API (5000/hour). Running 5+ topic queries per trending load will burn through this fast.
**Why it happens:** Each `searchGitHubRepos` call is a separate search API request.
**How to avoid:** (1) Limit topic queries to 3-4 per load. (2) Cache results with a TTL (5 minutes recommended). (3) Run "Explore" (general trending) as a single query, separate from topic-based "For You" queries. (4) Show cached results immediately, refresh in background.
**Warning signs:** 403 errors from GitHub, `x-ratelimit-remaining: 0` on search endpoints.

### Pitfall 2: Schema Migration on SQLite
**What goes wrong:** Prisma migrations on SQLite can fail if tables have data and new required columns lack defaults.
**Why it happens:** SQLite doesn't support `ALTER TABLE ADD COLUMN` with NOT NULL without a default.
**How to avoid:** Always add defaults to new columns. Use `@default(cuid())` for IDs, `@default(now())` for timestamps. The new tables (RecommendationFeedback, DismissedRepo) are fresh so this is low risk.
**Warning signs:** Migration errors mentioning "NOT NULL constraint failed".

### Pitfall 3: Python Agent Timeout Blocking UI
**What goes wrong:** Current 10-minute timeout means the trending page can hang for 10 minutes if the Python agent is slow/stuck.
**Why it happens:** The AbortController timeout is set to 600000ms.
**How to avoid:** Reduce to 45 seconds. Show fallback results quickly. Consider a two-phase approach: return fallback immediately, then upgrade with AI results if agent responds.
**Warning signs:** Users waiting >15 seconds with no feedback.

### Pitfall 4: Sending Too Much Context to Python Agent
**What goes wrong:** Sending all user repos (could be hundreds) as JSON to localhost:8010 creates a huge payload and slow processing.
**Why it happens:** User decision says "send all repos, not just 20."
**How to avoid:** Send all repos but with minimal fields: `{ fullName, language, tags, source }`. Skip description and counts for the context payload. Full data stays in the response enrichment step.
**Warning signs:** Slow AI agent responses, large request bodies.

### Pitfall 5: Duplicate Repos Between "For You" and "Explore"
**What goes wrong:** The same repo appears in both sections.
**Why it happens:** Popular repos in user's language will appear in both personalized and general trending queries.
**How to avoid:** Dedup by githubId. "For You" takes priority -- remove from "Explore" any repos already in "For You".
**Warning signs:** User sees same repo twice on the page.

## Code Examples

### Existing: fetchTrendingRepos (current, single 7-day window)
```typescript
// Source: src/lib/github.ts line 292-311
export async function fetchTrendingRepos(token: string, limit: number = 20): Promise<NormalizedRepo[]> {
  const date = new Date();
  date.setDate(date.getDate() - 7);
  const dateStr = date.toISOString().split("T")[0];
  const query = encodeURIComponent(`created:>${dateStr}`);
  const url = `${GITHUB_API_BASE}/search/repositories?q=${query}&sort=stars&order=desc&per_page=${limit}`;
  const response = await githubFetch(url, token);
  const data = await response.json();
  if (!data.items) return [];
  return data.items.map(normalizeRepo);
}
```

### Existing: Trending API route (current, Python agent only)
```typescript
// Source: src/app/api/trending/route.ts
// Current flow:
// 1. Fetch 20 user repos for context (LIMIT 20)
// 2. Fetch 30 trending repos (7-day window)
// 3. Send to Python agent at localhost:8010 (10-min timeout)
// 4. If agent fails -> return 503 error (NO FALLBACK)
// 5. Enrich recommendations with full repo data
```

### Existing: Scout chat message flow
```typescript
// Source: src/app/api/chat/[sessionId]/messages/route.ts
// Current flow:
// 1. Build search queries from user message (buildSearchQueries)
// 2. Search GitHub with multiple queries (up to 5, 8 results each)
// 3. Dedup by githubId
// 4. generateScoutResponse (tries Python agent, falls back to keyword scoring)
// 5. Save assistant message with repo suggestions as JSON string
// NOTE: conversationHistory is fetched but NOT sent to generateScoutResponse effectively
```

### Existing: TrendingActionButtons
```typescript
// Source: src/components/trending/action-buttons.tsx
// Has: Star toggle (optimistic), Fork (with confirm), Add to Compare link
// Pattern: useCallback + optimistic setState + revert on error
// Can extend: Add thumbs up/down buttons using same pattern
```

### Existing: RepoSuggestionCard
```typescript
// Source: src/components/scout/repo-suggestion-card.tsx
// Has: Why section, relevance score badge, Save to collection button
// Missing: "In your collection" label, star button, compare button
// Can extend: Add TrendingActionButtons-style actions
```

## State of the Art

| Old Approach (Current) | New Approach (Phase 5) | Impact |
|------------------------|------------------------|--------|
| Single 7-day window | Selectable day/week/month | More discovery options |
| 20 user repos for context | All repos with minimal fields | Better personalization |
| 10-minute Python timeout | 45-second timeout with auto-fallback | Usable without Python agent |
| No fallback on trending page | Improved fallback scorer on trending too | Page always shows results |
| Basic keyword fallback | Multi-factor scoring (language, topics, stars, recency) | Better offline recommendations |
| Single "recommendations" list | "For You" + "Explore" sections | Serendipitous discovery |
| No feedback mechanism | Thumbs up/down + dismiss | Learning system |
| Scout sends flat repo names | Scout sends full context (history, tags, collections) | Smarter responses |

## Caching Strategy (Claude's Discretion)

**Recommendation:** Server-side in-memory cache with 5-minute TTL per (userId, timeWindow, language) key.

Rationale:
- GitHub Search API limit is 30/minute -- without caching, a page refresh burns 4-8 queries
- On first load: fetch fresh, cache result
- On subsequent loads within 5min: serve cached, allow manual "Refresh" to bypass
- "Explore" section can have longer TTL (15 min) since it's not personalized
- Implementation: simple `Map<string, { data, expiresAt }>` in the route handler module scope (Next.js server modules persist across requests in dev and production)

## Topic Query Strategy (Claude's Discretion)

**Recommendation:** Run 3 topic queries derived from user's top 3 languages/tags.

- Extract top 3 languages from user repos (by count)
- Extract top 3 tags from user repos (by count)
- Build up to 3 unique topic queries: `created:>{date} topic:{tag} stars:>50`
- Run in parallel with `Promise.allSettled`
- Combined with 1 general trending query = 4 total search API calls per load
- Within rate limit budget (30/min) even with frequent refreshes

## Activity Tracking (Claude's Discretion)

**Recommendation:** Lightweight tracking using existing Prisma `updatedAt` fields.

- "Recently viewed" = repos whose GitHubViewerPane was opened (tracked client-side in sessionStorage, sent as context)
- "Recently starred" = repos with recent star action (can query from GitHub API or track locally)
- Implementation: Add optional `recentlyViewed: string[]` field to trending API request body, populated from sessionStorage
- Keep it simple -- avoid new Prisma models for activity tracking

## Python Agent Timeout (Claude's Discretion)

**Recommendation:** 45 seconds.

- Current: 600,000ms (10 minutes) -- absurdly long
- Scout chat already uses 120,000ms (2 minutes)
- 45 seconds is generous enough for a local LLM to process but short enough to not block the UI
- Fallback should kick in seamlessly -- user sees results either way

## Open Questions

1. **Python agent /api/recommendations request/response schema**
   - What we know: Accepts `{ userInterests, trendingRepos }`, returns `{ recommendations: [{ fullName, reason }] }`
   - What's unclear: Can we send more context fields (tags, collections) without breaking the agent?
   - Recommendation: Send additional context as optional fields -- Python agent can ignore what it doesn't understand. Test with agent running.

2. **Feedback loop into AI prompts**
   - What we know: User wants thumbs up/down to refine future recommendations
   - What's unclear: How to incorporate feedback into Python agent prompts vs fallback scorer
   - Recommendation: For fallback scorer, boost repos matching languages/topics of thumbs-up repos, penalize thumbs-down patterns. For Python agent, include feedback summary in the request payload as additional context.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Manual testing (no test framework configured) |
| Config file | none |
| Quick run command | `npm run build` (type checking) |
| Full suite command | `npm run build && npm run lint` |

### Phase Requirements -> Test Map

No formal requirement IDs were specified for Phase 5. Validation will be functional:

| Area | Behavior | Test Type | Validation Method |
|------|----------|-----------|-------------------|
| Trending filters | Time window selector changes API query | manual | Change filter, verify different results |
| Language filter | Language param filters trending results | manual | Select language, verify filtered results |
| For You / Explore | Two sections render with different repos | manual | Check page structure, verify dedup |
| Fallback scoring | Results appear when Python agent is off | manual | Stop Python agent, reload trending page |
| Timeout | Page doesn't hang >60s | manual | Stop Python agent, time the fallback |
| Thumbs feedback | Up/down persists and affects next load | manual | Click thumbs, refresh, verify stored |
| Dismiss repo | Dismissed repo doesn't reappear | manual | Dismiss, refresh, verify gone |
| Scout context | Better suggestions with richer context | manual | Send scout query, check response quality |
| Collection labels | "In your collection" shown on matching repos | manual | Verify label appears for saved repos |
| Action buttons | Star/collection/compare work on scout cards | manual | Click each action, verify behavior |

### Wave 0 Gaps
- [ ] Prisma migration for RecommendationFeedback and DismissedRepo tables
- [ ] No automated test infrastructure exists -- all validation is manual + `npm run build`

## Sources

### Primary (HIGH confidence)
- Source code: `src/lib/github.ts` -- current GitHub API integration patterns
- Source code: `src/lib/scout-ai.ts` -- current AI/fallback scoring
- Source code: `src/app/api/trending/route.ts` -- current trending endpoint
- Source code: `src/app/api/chat/[sessionId]/messages/route.ts` -- current scout flow
- Source code: `prisma/schema.prisma` -- current database schema
- [GitHub REST API Search Docs](https://docs.github.com/en/rest/search/search?apiVersion=2022-11-28) -- search qualifiers and rate limits

### Secondary (MEDIUM confidence)
- GitHub Search API rate limit of 30/minute -- based on documented limits for authenticated users

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH -- no new libraries, extending existing code
- Architecture: HIGH -- patterns established in phases 1-4, clear extension points
- Pitfalls: HIGH -- rate limits well-documented, SQLite migration patterns known
- Caching/timeout discretion items: MEDIUM -- reasonable defaults but need tuning with real usage

**Research date:** 2026-03-16
**Valid until:** 2026-04-16 (stable -- no fast-moving dependencies)
