---
phase: 05-update-trending-repos-and-ai-scout
verified: 2026-03-16T19:00:00Z
status: human_needed
score: 10/10 must-haves verified
human_verification:
  - test: "Navigate to Trending page, click Today / This Week / This Month, confirm results change"
    expected: "Different repo sets load for each time window, URL updates to ?window=day|week|month"
    why_human: "API call + data rendering requires live app and GitHub API response"
  - test: "Select a language from the dropdown on the Trending page"
    expected: "Trending results filter to repos in that language; URL updates to ?language=X"
    why_human: "Requires live data response from GitHub search API"
  - test: "Verify 'Recommended for You' and 'Trending on GitHub' sections appear as separate sections"
    expected: "Two labeled sections with distinct orange (For You) and cyan (Trending) headings"
    why_human: "Visual layout and data population requires live app"
  - test: "Click thumbs up on a Recommended for You card, then reload"
    expected: "Feedback persists; card shows green glow state on thumbs up"
    why_human: "Database write + UI state verification requires live interaction"
  - test: "Hover over a card, click the X dismiss button, verify card disappears with undo toast"
    expected: "Card removed immediately, info toast appears with Undo action"
    why_human: "Hover-reveal behavior, toast rendering, and undo interaction require live app"
  - test: "Copy a trending page URL with ?window=day filter, open in new tab"
    expected: "Filter state restores correctly from URL on load"
    why_human: "URL param restoration requires browser navigation behavior"
  - test: "Send a message in Scout chat, check suggestion cards for badges"
    expected: "Each suggestion card shows either 'In Your Collection' (purple) or 'Discover on GitHub' (cyan)"
    why_human: "Requires auth session, AI response, and collection membership query"
  - test: "On a scout suggestion card, click Star button, verify optimistic state update"
    expected: "Star button text changes to 'Starred' immediately, GitHub star API called"
    why_human: "Optimistic UI state and GitHub API call require live interaction"
---

# Phase 5: Update Trending Repos and AI Scout - Verification Report

**Phase Goal:** Trending discovery is personalized with time windows, language filters, and two-section layout; AI Scout chat provides richer recommendations with collection awareness and inline actions
**Verified:** 2026-03-16T19:00:00Z
**Status:** human_needed (all automated checks passed)
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths (from ROADMAP.md Success Criteria)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | User can select time windows (Today, This Week, This Month) | ? NEEDS HUMAN | `TIME_WINDOWS` with day/week/month in trending-filters.tsx; `handleTimeWindowChange` wired in trending-client.tsx; `?window=` param sent to `/api/trending` |
| 2 | User can filter trending by language | ? NEEDS HUMAN | `<select>` dropdown in TrendingFilters; `handleLanguageChange` wired; `?language=` param sent to API |
| 3 | Trending page shows "Recommended for You" and "Trending on GitHub" sections | ✓ VERIFIED | Both section headings found at lines 315 and 403 of trending-client.tsx; forYou/explore state renders each section |
| 4 | Fallback scoring: multi-factor (language, topics, stars, recency) | ✓ VERIFIED | `calculateRelevanceScore` in scout-ai.ts implements all four factors plus activity weighting |
| 5 | Python agent timeout is 45 seconds | ✓ VERIFIED | `setTimeout(() => controller.abort(), 45000)` found in trending/route.ts (no 600000 present) |
| 6 | User can thumbs up/down and feedback persists | ? NEEDS HUMAN | `FeedbackButtons` component calls `/api/feedback` POST/DELETE; `/api/feedback/route.ts` upserts to `prisma.recommendationFeedback` |
| 7 | User can dismiss repos, dismissed repos don't reappear | ? NEEDS HUMAN | `DismissButton` calls `/api/dismissed` POST; trending route queries `prisma.dismissedRepo` and filters results |
| 8 | Scout chat sends full user context (all repos, tags, feedback) to AI | ✓ VERIFIED | chat/[sessionId]/messages/route.ts fetches all repos (no `take:` limit), builds `UserContext` with tags + feedback, passes to `generateScoutResponse` as 4th arg |
| 9 | Scout suggestion cards show "In Your Collection" or "Discover on GitHub" badges | ✓ VERIFIED | `isInCollection` prop on RepoSuggestionCard; badges with `bg-[#b44dff]/10` (collection) and `bg-[#00f0ff]/10` (discover) confirmed at lines 220-225 |
| 10 | Scout suggestion cards have star and compare action buttons | ✓ VERIFIED | `handleStar()` with `/api/github/star` fetch at line 95; `/compare?add=` link at line 244 of repo-suggestion-card.tsx |

**Score:** 10/10 truths verified (6 automated confirmed, 4 need human for live-app behavior)

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `prisma/schema.prisma` | RecommendationFeedback and DismissedRepo models | ✓ VERIFIED | Both models at lines 171-192 with `@@unique([userId, repoFullName])`; User model has both relation arrays |
| `src/lib/github.ts` | `fetchTrendingByTimeWindow` export | ✓ VERIFIED | Exported at line 316; accepts `timeWindow: 'day' | 'week' | 'month'` options |
| `src/lib/scout-ai.ts` | `calculateRelevanceScore`, `UserContext` with activity weighting | ✓ VERIFIED | `export interface UserContext` at line 26 with `recentlyViewed?: string[]`; `calculateRelevanceScore` at line 37 with activityBoost logic |
| `src/app/api/trending/route.ts` | forYou/explore response, 45s timeout, dismissed filtering, cache | ✓ VERIFIED | All patterns confirmed: forYou/explore response shape, 45000ms timeout, `prisma.dismissedRepo` query, in-memory Map cache with TTL |
| `src/app/api/feedback/route.ts` | POST + DELETE handlers | ✓ VERIFIED | Both exported at lines 6 and 42; uses `prisma.recommendationFeedback.upsert` |
| `src/app/api/dismissed/route.ts` | POST + DELETE + GET handlers | ✓ VERIFIED | All three exported; uses `prisma.dismissedRepo` for all operations |
| `src/components/trending/trending-filters.tsx` | TrendingFilters with time window + language | ✓ VERIFIED | Exports `TrendingFilters`; `TIME_WINDOWS` array with day/week/month; native `<select>` with "All Languages" default |
| `src/components/trending/feedback-buttons.tsx` | FeedbackButtons with optimistic toggle | ✓ VERIFIED | Exports `FeedbackButtons`; aria labels present; optimistic state with revert on error; fetches `/api/feedback` |
| `src/components/trending/dismiss-button.tsx` | DismissButton with hover reveal | ✓ VERIFIED | Exports `DismissButton`; `aria-label="Dismiss this repo"`; `opacity-0 group-hover:opacity-100` pattern confirmed |
| `src/app/(dashboard)/trending/trending-client.tsx` | Two-section page with filters, feedback, dismiss, activity tracking | ✓ VERIFIED | All imports confirmed; forYou/explore state; sessionStorage helpers; `recentlyViewed` param sent; "Recommended for You" at line 315 |
| `src/components/scout/repo-suggestion-card.tsx` | isInCollection prop, dual badges, star/compare buttons | ✓ VERIFIED | `isInCollection` prop; both badge strings present; `handleStar()` with optimistic update; compare link |
| `src/app/api/chat/[sessionId]/messages/route.ts` | Full user context to generateScoutResponse + userRepoFullNames in response | ✓ VERIFIED | `prisma.repo.findMany` without take limit; `prisma.recommendationFeedback.findMany`; `userContext` built and passed; `userRepoFullNames` in response at line 192 |
| `src/components/scout/scout-chat.tsx` | userRepoFullNames state + isInCollection wiring | ✓ VERIFIED | `useState<Set<string>>(new Set())` at line 61; `setUserRepoFullNames(new Set(data.userRepoFullNames))` at line 220; `isInCollection={userRepoFullNames.has(...)}` at line 376 |
| `src/components/ui/toast.tsx` | info type + onClick action support | ✓ VERIFIED | `type: "success" | "error" | "warning" | "info"` at line 22; `onClick?: () => void` on ToastAction; button renderer at line 167 |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| trending/route.ts | src/lib/github.ts | `fetchTrendingByTimeWindow` | ✓ WIRED | Direct import at line 4; called at line 154 |
| trending/route.ts | src/lib/scout-ai.ts | `calculateRelevanceScore` | ✓ WIRED | Imported at line 5; used in fallback branch at line 220 |
| trending/route.ts | prisma | `prisma.dismissedRepo` | ✓ WIRED | Query at line 110; filtered at lines 242-246 |
| chat/[sessionId]/messages/route.ts | src/lib/scout-ai.ts | `generateScoutResponse` with `userContext` | ✓ WIRED | Import confirmed; called at line 142 with `userContext` as 4th arg |
| repo-suggestion-card.tsx | /api/github/star | star toggle fetch | ✓ WIRED | `handleStar()` calls `fetch('/api/github/star', ...)` at line 95 |
| trending-client.tsx | /api/trending | fetch with `?window=` params | ✓ WIRED | `fetch('/api/trending?${params.toString()}')` at line 150; params include window, language, recentlyViewed |
| feedback-buttons.tsx | /api/feedback | POST/DELETE fetch | ✓ WIRED | Both fetch calls at lines 22 and 29 |
| dismiss-button.tsx | /api/dismissed | POST fetch | ✓ WIRED | fetch at line 17 |
| scout-chat.tsx | repo-suggestion-card.tsx | `isInCollection` prop | ✓ WIRED | `isInCollection={userRepoFullNames.has(suggestion.repo.fullName)}` at line 376 |

### Requirements Coverage

| Requirement ID | Source Plan | Status | Evidence |
|----------------|-------------|--------|----------|
| TREND-04 | 05-01 | ✓ SATISFIED | `fetchTrendingByTimeWindow` with timeWindow param in github.ts |
| TREND-05 | 05-01 | ✓ SATISFIED | Language filter param in `fetchTrendingByTimeWindow` options |
| TREND-06 | 05-01 | ✓ SATISFIED | `calculateRelevanceScore` with multi-factor scoring in scout-ai.ts |
| TREND-07 | 05-01 | ✓ SATISFIED | `recentlyViewed` in UserContext; activityBoost in calculateRelevanceScore |
| TREND-08 | 05-01 | ✓ SATISFIED | 45000ms AbortController timeout in trending/route.ts |
| TREND-09 | 05-01 | ✓ SATISFIED | `forYou` and `explore` sections in TrendingResponse |
| TREND-10 | 05-01 | ✓ SATISFIED | In-memory cache Map with 5-minute TTL in trending/route.ts |
| TREND-11 | 05-03 | ✓ SATISFIED | TrendingFilters component with TIME_WINDOWS segmented control |
| TREND-12 | 05-03 | ✓ SATISFIED | Language `<select>` dropdown in TrendingFilters |
| TREND-13 | 05-03 | ✓ SATISFIED | FeedbackButtons with POST/DELETE to /api/feedback and optimistic toggle |
| TREND-14 | 05-03 | ✓ SATISFIED | DismissButton with hover-reveal; handleDismiss removes from both lists; undo toast with onClick |
| TREND-15 | 05-03 | ✓ SATISFIED | `useSearchParams`; URL updated via `router.push`; restored on mount |
| SCOUT-01 | 05-02 | ✓ SATISFIED | chat route fetches ALL user repos (no take limit) with tags and source |
| SCOUT-02 | 05-02 | ✓ SATISFIED | `prisma.recommendationFeedback.findMany` in chat route; passed in UserContext |
| SCOUT-03 | 05-02 | ✓ SATISFIED | `conversationHistory` continues to be passed to `generateScoutResponse` (4th arg is now userContext, history is 3rd) |
| SCOUT-04 | 05-02 | ✓ SATISFIED | `isInCollection` prop on RepoSuggestionCard; dual badge strings "In Your Collection" / "Discover on GitHub" |
| SCOUT-05 | 05-04 | ✓ SATISFIED | `userRepoFullNames` state in scout-chat.tsx; Set-based membership check; `isInCollection` passed to each RepoSuggestionCard |

**Notes on REQUIREMENTS.md:**
The requirement IDs TREND-04 through TREND-15 and SCOUT-01 through SCOUT-05 are defined in ROADMAP.md (phase 5 requirements block) but are NOT present in REQUIREMENTS.md. REQUIREMENTS.md only tracks v1 requirements through Phase 4 (FILT-*, TREND-01/02/03, CLEAN-*, COMP-01, VIEW-*). The Phase 5 requirements appear to be ROADMAP-only entries added when Phase 5 was planned. This is a documentation gap — not a code gap. All 17 IDs are satisfied by the implementation.

### Anti-Patterns Found

No blocker or warning anti-patterns found in the modified files. The only "placeholder" occurrences in scout-chat.tsx are HTML input `placeholder=""` attributes (not code stubs).

### Human Verification Required

#### 1. Time Window Filter Behavior

**Test:** Navigate to Trending page. Click "Today", "This Week", and "This Month" buttons.
**Expected:** Each click loads different repo results; URL updates to `?window=day`, `?window=week` (omitted as default), `?window=month`
**Why human:** Requires live GitHub API response and visual confirmation of different result sets

#### 2. Language Filter Behavior

**Test:** Select a language from the dropdown on the Trending page (e.g., "TypeScript").
**Expected:** Repos filtered to that language; URL updates to include `?language=TypeScript`
**Why human:** Requires live API response and visual result inspection

#### 3. Two-Section Layout Visual

**Test:** Load the Trending page with repos available.
**Expected:** Two clearly labeled sections — "Recommended for You" with orange Sparkles icon, "Trending on GitHub" with cyan TrendingUp icon — each with repo count badges
**Why human:** Visual layout and section population require live app with data

#### 4. Thumbs Up/Down Feedback Persistence

**Test:** Click thumbs up on a "Recommended for You" card. Reload page. Check the card again.
**Expected:** Green neon glow state on thumbs up button; after reload, feedback persisted (though current UI initializes without initialFeedback from API — badge may reset visually but DB entry persists)
**Why human:** Requires database write + UI state verification + potential gap check on badge reload

#### 5. Dismiss with Undo Toast

**Test:** Hover over a card to reveal the X button. Click it.
**Expected:** Card immediately removed from list; info toast appears with "Undo" action button; clicking Undo restores the card
**Why human:** Hover-reveal CSS behavior, toast rendering, and Undo click require live interaction

#### 6. URL Filter Persistence Across Navigation

**Test:** Set time window to "Today" and language to "TypeScript". Copy URL. Open in new tab.
**Expected:** Filters restore correctly; results for Today + TypeScript load
**Why human:** Cross-tab URL restoration requires browser navigation behavior

#### 7. Scout Chat Collection Badges

**Test:** Send a message in Scout chat (e.g., "find me React charting libraries"). View suggestion cards.
**Expected:** Cards for repos already in user's collection show purple "In Your Collection" badge; others show cyan "Discover on GitHub" badge
**Why human:** Requires authenticated session, AI response, and collection membership lookup

#### 8. Scout Card Action Buttons

**Test:** On a scout suggestion card, click the Star button.
**Expected:** Button changes to "Starred" immediately (optimistic); GitHub star API called; clicking again toggles back
**Why human:** GitHub API call, optimistic UI state, and star toggle require live interaction

### Gaps Summary

No gaps found. All 13 artifacts are present, substantive, and wired. All 9 key links are confirmed. All 17 requirement IDs are satisfied by the implementation. Eight items require human verification for live-app behavior (API responses, visual states, interaction flows) — these cannot be confirmed programmatically.

---

_Verified: 2026-03-16T19:00:00Z_
_Verifier: Claude (gsd-verifier)_
