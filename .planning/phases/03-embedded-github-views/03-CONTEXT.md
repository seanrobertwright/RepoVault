# Phase 3: Embedded GitHub Views - Context

**Gathered:** 2026-03-15
**Status:** Ready for planning

<domain>
## Phase Boundary

Users can browse issues, PRs, and commits for any repo from inside RepoVault without exhausting API rate limits. New tabs are added to the existing GitHubViewerPane. Write operations link out to GitHub per the hybrid approach (VIEW-06). No new pages or routes — changes are confined to the viewer pane and supporting API/caching infrastructure.

</domain>

<decisions>
## Implementation Decisions

### Tab content & layout
- **Issues tab:** Compact list — one line per issue with state badge (green dot = open, purple dot = closed), title, label chips, and relative age
- **Issues filter:** Open/Closed toggle buttons at top of list with counts (e.g., "Open (12)" / "Closed (45)"), defaults to Open
- **PRs tab:** Compact list — state badge (open/merged/closed with distinct colors), PR title, source branch name, relative age
- **Commits tab:** Compact list — short SHA (7 chars), commit message (first line only), author name, relative date
- All three tabs use consistent compact list styling within the cyberpunk theme

### Viewer entry & scope
- New tabs added to **GitHubViewerPane only** (the full-featured viewer at `src/components/github-viewer/GitHubViewerPane.tsx`). The simpler `repo-viewer-pane.tsx` stays unchanged
- Existing `type Tab` extended from `"readme" | "code" | "about"` to include `"issues" | "prs" | "commits"`
- **All repos get tabs** — including external/starred repos the user doesn't own. GitHub's API allows reading public repo data regardless of ownership
- **Empty/error states:** Styled empty message ("No issues found" or "Couldn't load data — View on GitHub") with a fallback link to the corresponding GitHub page
- **Page size:** 25 items initially per tab, with a "Load more" button at bottom to fetch next page

### Caching & rate limits
- ETag conditional requests for Issues/PRs/Commits API calls — scoped to viewer tabs only, existing API calls unchanged
- Cache staleness window: 5 minutes — cached data served for 5 min, then revalidated via ETag conditional request (304 = serve cache, 200 = update cache)
- **Cache storage:** Claude's discretion (in-memory Map vs other approach)
- **Rate limit UX:** When remaining quota drops below ~10%, show a warning banner in the viewer: "Rate limit low — data may be stale. Resets in X min." Stop new fetches and serve cached data only

### Write operations & GitHub links
- **Contextual action buttons per tab:** Issues tab → "+ New Issue" button, PRs tab → "+ New PR" button — each opens the correct GitHub page in a new tab
- **Individual items are clickable:** Clicking an issue/PR/commit title opens the detail page on GitHub in a new tab
- **Global "Open on GitHub" link** in the viewer header bar, always visible regardless of active tab — quick escape hatch to full GitHub repo page

### Claude's Discretion
- Cache storage implementation (in-memory Map vs alternative)
- Exact PR state badge colors (open/merged/closed)
- Loading skeleton design for tab content
- "Load more" button styling
- Tab ordering within the viewer
- Rate limit percentage threshold tuning

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Requirements & roadmap
- `.planning/REQUIREMENTS.md` — VIEW-01, VIEW-02, VIEW-03, VIEW-06, VIEW-07 acceptance criteria
- `.planning/ROADMAP.md` §Phase 3 — Success criteria (5 checkpoints) and dependency on Phase 2

### Existing viewer code
- `src/components/github-viewer/GitHubViewerPane.tsx` — Primary viewer pane (602 lines). Tab system to extend, slide-in pane with keyboard close. Has `type Tab`, `GitHubInfo` interface, `AboutTab`, `CloneOptions` components
- `src/components/github-viewer/ReadmeViewer.tsx` — Readme tab implementation (266 lines) — pattern to follow for new tab components
- `src/components/github-viewer/FileTreeBrowser.tsx` — Code tab implementation (11.2KB) — another tab component pattern

### GitHub API utilities
- `src/lib/github.ts` — `githubFetch()` handles auth headers and rate limit errors; `GitHubApiError` class with `status` and `rateLimitReset` fields — extend for ETag support

### Prior phase context
- `.planning/phases/02-trending-inline-actions/02-CONTEXT.md` — Phase 2 established rate limit toast pattern and GitHub API route patterns

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `GitHubViewerPane.tsx`: Tab system with `type Tab = "readme" | "code" | "about"` — extend with new tab types
- `githubFetch()` in `src/lib/github.ts`: Handles auth headers, rate limit detection — add ETag conditional request support here
- `GitHubApiError` class: Has `rateLimitReset` field — use for rate limit banner countdown
- `ReadmeViewer.tsx` and `FileTreeBrowser.tsx`: Patterns for building tab content components with loading states

### Established Patterns
- Viewer tabs are separate components rendered conditionally by `activeTab` state
- API routes use NextAuth `getServerSession()` for auth, extract GitHub token from `session.accessToken`
- Client components use `fetch()` with `credentials: "include"` for authenticated API calls
- Cyberpunk/synthwave dark neon theme (Tailwind CSS) with neon accents

### Integration Points
- `GitHubViewerPane.tsx` line 29: `type Tab` needs new values added
- `GitHubViewerPane.tsx` tab rendering logic: Add new tab buttons and conditional content
- New API routes needed for Issues/PRs/Commits with ETag caching layer
- `repo-card.tsx` passes `onViewerOpen` callback — no changes needed, viewer opens same way

</code_context>

<specifics>
## Specific Ideas

- Compact list layout for all three tabs — dense, scannable, one line per item
- Issue state badges: filled green dot (open), outlined purple dot (closed) — matches the cyberpunk color palette
- Open/Closed toggle on Issues tab mirrors GitHub's own pattern but styled in neon
- Clicking any item title is a direct link to that item on GitHub — the viewer is for browsing, GitHub is for acting
- Rate limit banner is a defensive measure — stops fetching and serves stale cached data rather than burning remaining quota

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope.

</deferred>

---

*Phase: 03-embedded-github-views*
*Context gathered: 2026-03-15*
