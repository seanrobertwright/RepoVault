# Phase 2: Trending Inline Actions - Context

**Gathered:** 2026-03-15
**Status:** Ready for planning

<domain>
## Phase Boundary

Add inline star/fork action buttons and an "Add to comparison" shortcut to trending repo cards. Users can star, unstar, fork, and send trending repos to the comparison page — all without leaving RepoVault. No new pages or routes for display; changes are confined to trending cards and supporting API routes.

</domain>

<decisions>
## Implementation Decisions

### Button styling & placement
- Labeled buttons with icon + text (e.g., `[ ★ Star 1.2k ]  [ ⑂ Fork 345 ]  [ + Compare ]`)
- Positioned in a horizontal bottom row at the card footer — natural action zone
- Star button: neon yellow/gold glow; Fork button: cool cyan glow — distinct colors within cyberpunk theme
- Counts displayed on the buttons themselves (not separate from action)
- "Add to comparison" in the same row but with secondary/ghost styling — available but visually quieter
- Check star/fork status on page load via GitHub API — buttons show filled/active state for already-acted repos
- Star button is a toggle: clicking a starred repo unstars it (matches GitHub behavior)

### Optimistic update behavior
- Instant fill + count bump on star click — button fills with neon glow, count increments by 1 immediately, reverts if API fails
- Fork requires a confirmation dialog before executing: "Fork owner/repo to your account?" with confirm/cancel
- After successful fork: button changes to "Forked ✓" and becomes disabled (non-clickable)
- Failed actions show a non-blocking toast notification at bottom — "Failed to star repo. Try again." — auto-dismisses after 5s
- On error revert: button returns to previous state (unfilled, original count)

### Comparison shortcut flow
- Clicking "Add to comparison" navigates to `/compare?add=owner/repo` — comparison page fetches GitHub data on load
- Trending repo is added to the existing comparison set (non-destructive) — does not clear previously loaded repos
- URL query string approach: simple, shareable, works with existing comparison page routing

### Error & edge cases
- Rate limit hit: disable ALL action buttons on the page + toast "GitHub rate limit reached. Try again in X minutes"
- Missing OAuth scopes (e.g., no `public_repo` for forking): toast with re-auth link to expand permissions
- Already-starred detection: handled by pre-filled button state from load-time status check — clicking unstars, no special case needed

### Claude's Discretion
- Toast component implementation (use existing or create new)
- Fork confirmation dialog styling
- Exact button sizing and spacing within cyberpunk card layout
- Loading/skeleton state for initial star/fork status check
- API error retry strategy details

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Trending feature
- `.planning/REQUIREMENTS.md` — TREND-01, TREND-02, TREND-03 acceptance criteria
- `.planning/ROADMAP.md` §Phase 2 — Success criteria and dependency on Phase 1

### Existing code
- `src/app/(dashboard)/trending/trending-client.tsx` — Current trending card rendering (add buttons here)
- `src/app/api/trending/route.ts` — Trending data fetch + AI recommendations merge
- `src/lib/github.ts` — GitHub API utilities (fetchTrendingRepos, normalizeRepo, GitHubApiError)
- `src/app/api/repos/[id]/star/route.ts` — Existing star API (Prisma-based, won't work for trending)
- `src/app/api/repos/[id]/fork/route.ts` — Existing fork API (Prisma-based, won't work for trending)

### Comparison integration
- `src/app/(dashboard)/compare/compare-client.tsx` — Comparison page client (must handle `?add=owner/repo` query param)
- `src/app/(dashboard)/compare/page.tsx` — SavedComparison interface, server component

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `src/lib/github.ts` — `githubFetch()` handles auth headers and rate limit errors; `GitHubApiError` class has `status` and `rateLimitReset` fields
- `src/app/(dashboard)/trending/trending-client.tsx` — `Recommendation` interface has `githubId`, `fullName`, `stars`, `forks` fields needed for action buttons
- Existing `/api/repos/[id]/star` and `/api/repos/[id]/fork` routes — patterns to follow, but need NEW routes for trending repos (which aren't in Prisma)

### Established Patterns
- API routes use NextAuth `getServerSession()` for auth, extract GitHub token from `session.accessToken`
- Client components use `fetch()` with `credentials: "include"` for authenticated API calls
- Phase 1 used FilterChip-style interactive elements in the stats bar — similar interactive pattern for trending buttons

### Integration Points
- **New API routes needed:** `/api/github/star` and `/api/github/fork` — operate on GitHub fullName (owner/repo) directly, not Prisma IDs
- **Comparison page:** Must parse `?add=owner/repo` query param and auto-fetch that repo's data on load
- **Trending client:** Bottom of each card gets action button row

</code_context>

<specifics>
## Specific Ideas

- Button layout reference: `[ ★ Star 1.2k ]  [ ⑂ Fork 345 ]  [ + Compare ]` — counts on buttons, comparison secondary
- Star toggle matches GitHub's own star/unstar behavior
- Fork confirmation is important because forks create real repos on the user's account (harder to undo than stars)
- Pre-roadmap decision: Use separate `/api/github/star` and `/api/github/fork` routes since trending repos aren't in Prisma

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 02-trending-inline-actions*
*Context gathered: 2026-03-15*
