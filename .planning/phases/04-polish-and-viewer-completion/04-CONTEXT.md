# Phase 4: Polish and Viewer Completion - Context

**Gathered:** 2026-03-16
**Status:** Ready for planning

<domain>
## Phase Boundary

Bookmarkable filtered dashboard views (FILT-04), a Management tab with branch list and settings deep-links (VIEW-04), a github.dev shortcut from the Code tab (VIEW-05), GitHubViewerPane wiring to All Repos/Collections/Trending pages, and repo deduplication on dashboard/All Repos. No new features beyond what ROADMAP.md scopes plus the agreed polish items.

</domain>

<decisions>
## Implementation Decisions

### URL filter persistence
- Query string params for each filter type: `?starred=1&forked=1&language=Python&tags=frontend,backend&q=react`
- Filters restore silently on page load from URL — no toast or animation, just filtered results with active chips
- Each filter toggle pushes a new browser history entry — back button undoes last filter change
- Search query (`q=`) also persists in URL alongside filter params
- Tag filters persist as comma-separated `tags=` param, using AND logic per Phase 1 decision
- Invalid filter params (e.g., language not in repo set) show empty state with active chip visible so user can clear it — no silent dropping

### Management tab (VIEW-04)
- New "Management" tab added to GitHubViewerPane
- **Branch list:** Compact list with branch name and default branch badge — no last commit info (avoids extra API calls)
- **Settings deep-links:** Grouped card below branches with icon + label links in a compact grid:
  - General settings (gear icon)
  - Collaborators (people icon)
  - Branch protection rules (shield icon)
  - Danger zone / delete/transfer (warning icon)
- All settings links open GitHub in a new tab
- **Non-owned repos:** Show branch list only, hide settings links section entirely — clean degradation
- Uses existing ETag caching infrastructure from Phase 3 for branch API calls

### github.dev shortcut (VIEW-05)
- Button positioned top-right of Code tab header area
- Styled as icon + text label: "Open in github.dev" with neon accent consistent with viewer action buttons
- Always shown regardless of repo visibility (public or private) — github.dev handles its own auth
- Opens `https://github.dev/{owner}/{repo}` in a new tab

### GitHubViewerPane wiring
- **All Repos page:** Wire `all-repos-client.tsx` to open GitHubViewerPane (same slide-in viewer as dashboard) instead of current behavior
- **Collections page:** Wire collection repo cards to open GitHubViewerPane
- **Trending page:** Wire trending repo cards to open GitHubViewerPane (coexists with Phase 2 action buttons)
- All pages use the same `GitHubViewerPane` component with identical tab set

### Repo deduplication
- Dashboard and All Repos pages deduplicate repos that appear as both starred and forked
- Dedup by GitHub repo fullName (owner/repo) — merge into single card showing both star and fork badges
- Clicking starred filter OR forked filter matches the combined card
- Both source indicators visible on the merged card

### Claude's Discretion
- Next.js URL sync implementation approach (useSearchParams, window.history, or router)
- Management tab icon choices and exact grid layout
- Branch list loading/empty states
- Dedup merge strategy in the data layer (client-side vs server-side)
- github.dev button icon choice
- How to detect repo ownership for settings link visibility

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Requirements & roadmap
- `.planning/REQUIREMENTS.md` — FILT-04, VIEW-04, VIEW-05 acceptance criteria
- `.planning/ROADMAP.md` §Phase 4 — Success criteria (3 checkpoints) and dependency on Phase 3

### Dashboard filtering code
- `src/app/(dashboard)/dashboard-client.tsx` — Current filter state management (FilterChip array, source/language/tag filters). URL sync hooks into this
- `src/app/(dashboard)/page.tsx` — Dashboard server component, passes initialRepos to client

### Viewer code
- `src/components/github-viewer/GitHubViewerPane.tsx` — Primary viewer (650 lines). Tab type, GitHubInfo interface, tab rendering. Add Management tab here
- `src/components/github-viewer/ReadmeViewer.tsx` — Tab component pattern to follow
- `src/components/github-viewer/FileTreeBrowser.tsx` — Code tab where github.dev button goes

### Pages to wire GitHubViewerPane
- `src/app/(dashboard)/repos/all-repos-client.tsx` — All Repos client (no viewer currently)
- `src/app/(dashboard)/trending/trending-client.tsx` — Trending client (has action buttons, no viewer)
- `src/app/(dashboard)/collections/` — Collections page (needs viewer wiring)

### GitHub API & caching
- `src/lib/github.ts` — githubFetch() with ETag support, GitHubApiError class — use for branch API calls

### Prior phase context
- `.planning/phases/01-cleanup-and-quick-wins/01-CONTEXT.md` — Filter interaction decisions, filter combination semantics (OR within group, AND for tags)
- `.planning/phases/03-embedded-github-views/03-CONTEXT.md` — Viewer tab patterns, ETag caching, rate limit UX, hybrid approach

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `GitHubViewerPane.tsx`: Tab system with `type Tab` — extend with `"management"` tab type
- `repo-card.tsx` / `repo-grid.tsx`: `onViewerOpen` callback pattern — replicate in All Repos, Collections, Trending pages
- `githubFetch()` with ETag caching — reuse for branch list API calls
- `FilterChip` array in `dashboard-client.tsx` — source of truth for filter state, sync to/from URL

### Established Patterns
- Viewer tabs are separate components rendered conditionally by `activeTab` state
- Dashboard uses `useMemo` for filtering/computed values
- Cyberpunk/synthwave dark neon theme with Tailwind CSS
- Action buttons use neon accent colors (yellow/gold for star, cyan for fork)

### Integration Points
- `dashboard-client.tsx` filter state management — add URL sync (read on mount, write on change)
- `GitHubViewerPane.tsx` `type Tab` — add `"management"` value
- `FileTreeBrowser.tsx` — add github.dev button to header area
- `all-repos-client.tsx`, trending and collections clients — add GitHubViewerPane state + rendering
- Dashboard repo data layer — add dedup logic before rendering

</code_context>

<specifics>
## Specific Ideas

- URL format example: `?starred=1&forked=1&language=Python&tags=frontend,backend&q=react`
- Settings deep-links as icon+label grid: gear/General, people/Collaborators, shield/Branches, warning/Danger zone
- github.dev button: "Open in github.dev" with icon, top-right of Code tab header
- Dedup shows both badges (star + fork) on a single card rather than hiding one source
- Tags page "Add Tag" functionality noted for future phase (scope creep — new capability)

</specifics>

<deferred>
## Deferred Ideas

- **Tags page: Add Tag functionality** — User wants easy bulk tag creation without excessive clicking. New capability — belongs in its own phase.

</deferred>

---

*Phase: 04-polish-and-viewer-completion*
*Context gathered: 2026-03-16*
