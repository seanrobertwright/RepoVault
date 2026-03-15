# Feature Research

**Domain:** GitHub repository dashboard — personal vault with embedded browsing, filtering, comparison, and trending actions
**Researched:** 2026-03-15
**Confidence:** HIGH (codebase audit) / MEDIUM (ecosystem patterns via WebSearch)

---

## Context: What Already Exists

Before categorizing new features, note what the codebase already ships:

- Dashboard with search, filter chips (language/source/tag types), stats bar, repo grid
- Side-panel viewer (`RepoViewerPane`) with Code (file tree) and README tabs
- `RepoActions` bar: star/unstar (with live GitHub API sync), fork, clone dropdown, open on GitHub, ZIP download
- Comparison page: selector, side-by-side metrics table (8 metrics, winner highlighting), bar/radar charts, activity timeline, save/share/copy
- Trending page: AI-curated recommendations with AI explanation header, refresh, external link only (no inline star/fork)
- FilterChips component: renders active filters with remove/clear-all — but no UI to _add_ starred/forked/language filters from the dashboard itself
- Stats bar: shows counts (total, starred, forked, languages) — currently static display, not clickable to filter

**Gap summary for v1.0 Polishing:**
1. Stats bar star/fork counts are not clickable to set a filter
2. Language filter has no dropdown/picker on the dashboard — filter chips exist but no mechanism to add them
3. Trending repo cards have no inline star/fork buttons (only "View on GitHub")
4. Comparison UX has rough edges (no loading states on data freshness, no empty-state guidance, selector search is limited)
5. Embedded viewer only has Code + README tabs — no Issues, PRs, Commits, or management tabs
6. Web terminal page exists and must be deleted

---

## Feature Landscape

### Table Stakes (Users Expect These)

Features users assume exist in any repo management dashboard. Missing these = product feels broken or half-built.

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Filter by starred/forked via stats bar click | Stats bar shows counts — clicking a number and filtering is the standard pattern in every list dashboard (Gmail label counts, GitHub search filters) | LOW | Stats bar and FilterChips infrastructure already exist; wire `onClick` on starred/forked stat cards to add a source filter chip |
| Language filter picker | Language is the primary organizational axis for dev tooling; users expect to click a language and see only those repos | LOW | Languages are already computed in `dashboard-client.tsx`; needs a dropdown or filter pill in the search area populated from `initialRepos` language set |
| Inline star action on trending cards | Star/fork actions in `RepoActions` already exist for the main viewer; trending cards showing a repo with no action feels like a read-only newspaper — users expect to act | LOW | The `POST /api/repos/[id]/star` and GitHub API infrastructure already exists; trending cards just need a star button wired to the same API pattern as `RepoActions` |
| Inline fork action on trending cards | Same reasoning as star | LOW | `POST /api/repos/[id]/fork` already exists; fork is async on GitHub's side, so show loading state and open result in new tab (same pattern as existing fork button) |
| Issues tab in embedded viewer | The side-panel viewer sells itself as an embedded GitHub experience; issues are the most-visited secondary page on any repo after the code | MEDIUM | GitHub REST API: `GET /repos/{owner}/{repo}/issues` (paginated, label/state filters); render as a list with state badge, title, number, author, label chips |
| PR tab in embedded viewer | Pull requests are the primary signal of a repo's health and activity; power users check PRs to evaluate if a project is actively maintained | MEDIUM | `GET /repos/{owner}/{repo}/pulls`; same list pattern as issues; link to GitHub for individual PR details |
| Commits tab in embedded viewer | Commit history is how developers gauge recent activity pace — more meaningful than "last pushed" timestamp | MEDIUM | `GET /repos/{owner}/{repo}/commits`; show SHA (short), message, author, date; link out to GitHub for diff |
| Remove web terminal | Dead code from Docker-era; the page exists at `/terminal`, wastes nav space and confuses users | LOW | Delete `src/app/(dashboard)/terminal/` directory and remove nav link — straightforward cleanup |
| Comparison: data freshness signal | Users who save a comparison and reload it days later cannot tell if the metrics are stale; every analytics dashboard shows "last updated" | LOW | Show a "Data as of: [date]" label on the comparison table header; the data comes from the DB which was last synced on import |

### Differentiators (Competitive Advantage)

Features that go beyond what comparable tools (Astral, Star Manager, github-stars-dashboard) offer. These align with RepoVault's core value: an organized, visually striking hub that replaces GitHub stars + bookmarks + mental notes.

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Cyberpunk-styled issues/PR list with state badges | Competitors link out to github.com for everything; a styled in-app issues view with neon state badges (open = cyan, closed = magenta, merged = purple) makes the embedded experience feel native rather than bolted on | MEDIUM | State badge component reusable across issues and PRs; color-code open/closed with the existing neon palette |
| "Add to comparison" quick action from trending | Trending repos are discovery tools; letting users immediately compare a trending repo against one they already track (without leaving the trending page) is a workflow no competitor offers | LOW | Add a "Compare" button on trending cards that navigates to `/compare?repos=[existingId],[trendingFullName]`; requires the comparison page to accept full GitHub names, not just DB IDs |
| Filter persistence across navigation | Most dashboard tools reset filters on page reload; persisting active filters in the URL query string means users can bookmark a filtered view (e.g., all TypeScript starred repos) | LOW | Replace `useState` filters with `useSearchParams` — Next.js App Router supports this natively; no backend changes needed |
| Comparison: add repo from GitHub (not just vault) | The comparison selector currently only shows repos in the local DB; power users want to compare a repo they haven't imported yet against one they have | HIGH | Requires a GitHub repo search input calling `GET /search/repositories`; adds a new code path; defer unless comparison is a focus feature |
| Repo management tab (branch list, settings link) | A "Management" tab in the side panel showing branch names, default branch, visibility, and deep links to GitHub settings/collaborators covers the "quick glance before doing something" use case without trying to replicate GitHub's settings UI | LOW | `GET /repos/{owner}/{repo}/branches` for branch list; all management operations link out to GitHub (`/settings`, `/branches`, `/graphs/contributors`) — hybrid model per project spec |

### Anti-Features (Commonly Requested, Often Problematic)

Features to deliberately not build in v1.0, with rationale.

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| Full inline issue/PR creation | Users see issues listed and want to file one without leaving | GitHub's issue creation UI has label pickers, assignees, milestones, markdown preview — replicating it is weeks of work and will always feel worse than GitHub itself | Link to `github.com/{owner}/{repo}/issues/new` — opens in new tab, no scope creep |
| Real-time activity feed / webhooks | Developers want live commit/PR notifications | Requires webhook registration per repo, a webhook receiver endpoint, persistent connections or polling — massive scope for a local personal tool; rate limits compound the problem | On-demand refresh button (already exists pattern in trending; copy for repo viewer tabs) |
| Full GitHub code editor | Code browsing in the viewer is useful; editing sounds like a logical next step | github.dev / VS Code in browser solve this already; building an editor is a project unto itself | Link to `github.dev/{owner}/{repo}` from the Code tab header — one line of code, massive value |
| Diff viewer for commits | Users who click a commit want to see the diff | GitHub's diff renderer handles syntax highlighting, large files, and binary detection; replicating it takes weeks | Link individual commits to `github.com/{owner}/{repo}/commit/{sha}` — already the pattern for "View on GitHub" buttons |
| iFrame embed of github.com pages | The temptation to just iframe github.com for the embedded experience | github.com sends `X-Frame-Options: DENY` and `frame-ancestors 'none'` CSP — iframes are blocked by browsers entirely; this approach will not work | Use the GitHub REST API to fetch data and render with custom cyberpunk UI (the existing approach in `FileTree`, `ReadmeViewer`) |
| Multi-account GitHub support | Power users have work and personal GitHub accounts | NextAuth.js sessions are single-account per session; multi-account requires session switching, credential management, and separate API token scoping — far outside personal tool scope | Document that users can run two instances on different ports if needed |
| Sorting in comparison table | Users might want to sort repos by a metric within the comparison | The comparison table is intentionally a fixed metric list, not a data grid; adding sorting adds complexity (sort state, sort indicators) for minimal gain since users pick repos intentionally | Winner trophy highlighting already draws attention to the best value per metric |

---

## Feature Dependencies

```
Dashboard Filter: Starred/Forked (stats bar click)
    └──requires──> FilterChips add mechanism (currently missing from DashboardClient)
                       └──already exists──> FilterChips render component

Dashboard Filter: Language dropdown
    └──requires──> Language list computed from initialRepos (already in DashboardClient)
    └──requires──> UI trigger (dropdown or button — needs to be added near SearchBar)

Trending: Inline Star button
    └──requires──> Repo exists in local DB (trending repos may not be in DB yet)
    └──depends on──> Import or inline-add flow for trending repos not yet in vault

Trending: Inline Fork button
    └──same dependency as star above──> repo must be in DB OR fork via direct GitHub API call

Embedded Viewer: Issues tab
    └──requires──> GitHub API session token (already available via NextAuth session)
    └──requires──> Rate limit budget (5,000 req/hr authenticated; each tab load = ~1 request)
    └──enhances──> Commits tab (same panel infrastructure)

Embedded Viewer: PRs tab
    └──requires──> Same as Issues tab

Embedded Viewer: Commits tab
    └──requires──> Same as Issues tab

Embedded Viewer: Management tab
    └──requires──> `GET /repos/{owner}/{repo}/branches` API call
    └──no conflicts with other tabs (read-only data)

Comparison: Data freshness signal
    └──requires──> Knowing when data was last synced (already stored as `updatedAt` in DB)
    └──no new infrastructure needed

Remove web terminal
    └──conflicts with──> nothing (pure deletion)
    └──requires──> Nav link removal in layout
```

### Dependency Notes

- **Trending star/fork requires repo-in-DB:** The existing `RepoActions` star button uses `repoId` (local DB ID). Trending recommendations may show repos not yet in the vault. Two options: (a) import the repo first then star/fork, or (b) call the GitHub API directly with `owner/repo` rather than going through the local DB route. Option (b) is simpler for trending; option (a) gives the user the repo in their vault which may actually be desired behavior.

- **Rate limits are not a blocking concern for v1.0:** The embedded viewer fetches data on tab click, not on page load. With 5,000 requests/hr authenticated, a personal tool user browsing repos will never approach the limit. Cache responses in component state (already the pattern in `FileTree`/`ReadmeViewer`).

- **Issues/PRs/Commits tabs share the same panel infrastructure:** They are additive tabs inside `RepoViewerPane` — the tab bar already handles `Tab = "code" | "readme"` as a union type. Expanding it to include `"issues" | "prs" | "commits" | "management"` is the only structural change.

---

## MVP Definition (for v1.0 Polishing milestone)

This is a polish milestone, not a greenfield build. MVP means: what's the minimum set that delivers the milestone goal?

### Launch With (v1.0)

- [x] Dashboard filter: starred toggle (stats bar click adds source:star filter chip)
- [x] Dashboard filter: forked toggle (stats bar click adds source:fork filter chip)
- [x] Dashboard filter: language picker (dropdown near search, populated from repo language list)
- [x] Trending: inline star button (with optimistic update + revert on error)
- [x] Trending: inline fork button (opens fork result in new tab)
- [x] Remove web terminal (delete `/terminal` route and nav link)
- [x] Comparison: data freshness timestamp on table header
- [x] Embedded viewer: Issues tab (list with open/closed badge, title, number, link out)
- [x] Embedded viewer: PRs tab (list with state badge, title, number, link out)
- [x] Embedded viewer: Commits tab (SHA, message, author, date, link out)

### Add After Validation (v1.x)

- [ ] Filter persistence in URL query string — add when users report losing filter state on navigation
- [ ] Embedded viewer: Management tab (branches, settings links) — add after Issues/PRs/Commits prove value
- [ ] "Add to comparison" button on trending cards — add if comparison usage picks up
- [ ] Link to `github.dev` from Code tab — trivially low effort, high value, can be a one-liner addition

### Future Consideration (v2+)

- [ ] Comparison: search GitHub repos not in vault — significant scope increase; validate demand first
- [ ] Issue/PR label filtering in embedded viewer — adds complexity; link to GitHub with pre-filtered URL as interim

---

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| Remove web terminal | MEDIUM (cleanup) | LOW | P1 |
| Dashboard filter: starred/forked | HIGH | LOW | P1 |
| Dashboard filter: language picker | HIGH | LOW | P1 |
| Trending inline star button | HIGH | LOW | P1 |
| Trending inline fork button | MEDIUM | LOW | P1 |
| Comparison data freshness label | MEDIUM | LOW | P1 |
| Embedded viewer: Issues tab | HIGH | MEDIUM | P1 |
| Embedded viewer: PRs tab | HIGH | MEDIUM | P1 |
| Embedded viewer: Commits tab | MEDIUM | MEDIUM | P2 |
| Embedded viewer: Management tab | LOW | LOW | P2 |
| Filter persistence in URL | MEDIUM | LOW | P2 |
| "Add to comparison" from trending | MEDIUM | LOW | P2 |
| Link to github.dev from Code tab | HIGH | LOW | P1 (one-liner) |

**Priority key:**
- P1: Must have for v1.0 milestone
- P2: Should have, add when core is done or in v1.x
- P3: Nice to have, future consideration

---

## Competitor Feature Analysis

| Feature | Astral | github-stars-dashboard | RepoVault (current) | RepoVault (v1.0 target) |
|---------|--------|----------------------|---------------------|--------------------------|
| Language filter | Smart filter rules (complex) | Basic | Filter chips exist, no picker UI | Dropdown language picker |
| Starred/forked toggle | Tag-based only | None | Filter chips exist, no trigger | Stats bar click |
| Inline star/fork action | None (link to GitHub) | None | In repo viewer pane | Also in trending cards |
| Embedded code browser | None | None | File tree + README | File tree + README (existing) |
| Issues/PR view | None (link out) | None | None | Issues + PRs tabs in viewer |
| Commit history | None | None | None | Commits tab in viewer |
| Repo comparison | None | Basic | Full (metrics, charts, timeline) | + data freshness label |
| AI recommendations | None | None | Trending page | Trending page + inline actions |
| Cyberpunk theme | No | No | Yes | Yes |

**Key observation:** No competitor offers an embedded issues/PR view or inline actions on trending repos. These are genuine differentiators. The iFrame approach is technically impossible (GitHub blocks it via CSP), so the custom API-based rendering approach is the only viable path and is already the established pattern in the codebase.

---

## Implementation Notes for Each Feature

### Dashboard Filters (starred/forked/language)
The `StatsBar` component renders stat cards. Each starred/forked card needs an `onClick` prop that calls a new `onFilterBySource(source: "star" | "fork")` callback in `DashboardClient`. This adds a `FilterChip` of type `"source"`. For language, a new `LanguagePicker` component (a dropdown or button group) rendered in the search row uses the language list computed from `initialRepos`. Clicking a language adds a `FilterChip` of type `"language"`.

### Trending Inline Actions
The `TrendingClient` renders recommendation cards. Each card needs a star button (same pattern as `RepoActions.toggleStar`) and a fork button. The complication: trending repos may not have a local DB ID. The cleanest approach is to call the GitHub API directly from a new API route `/api/github/star` and `/api/github/fork` that accept `owner` and `repo` params rather than a local DB ID. This avoids requiring import before acting.

### Embedded Viewer: Issues/PRs/Commits Tabs
The `RepoViewerPane` tab union type extends to include `"issues" | "prs" | "commits"`. Each new tab renders a new component (`IssuesList`, `PRList`, `CommitsList`) that fetches from a new Next.js API route:
- `GET /api/repos/[id]/issues` → proxies to `GET /repos/{owner}/{repo}/issues`
- `GET /api/repos/[id]/pulls` → proxies to `GET /repos/{owner}/{repo}/pulls`
- `GET /api/repos/[id]/commits` → proxies to `GET /repos/{owner}/{repo}/commits`

Each list component uses the same pattern as the existing `FileTree` and `ReadmeViewer` (fetch on mount, loading state, error state). GitHub rate limit for authenticated users is 5,000 req/hr — no concern for a personal tool.

### Comparison Data Freshness
The `ComparisonTable` header adds a subtitle: "Data synced: [date]". The date comes from the `updatedAt` field on the repos passed in, using `Math.min` across all selected repos' `updatedAt` timestamps to show the oldest sync date (most conservative).

### Remove Web Terminal
Delete `src/app/(dashboard)/terminal/` directory. Remove the terminal nav link from the layout sidebar. Verify no other files import from this path.

---

## Sources

- Codebase audit: `/c/Projects/tp1/src/` — HIGH confidence on what exists vs what's missing
- [Astral GitHub stars organizer](https://github.com/astralapp/astral) — competitor feature reference
- [GitHub REST API rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) — 5,000 req/hr authenticated, MEDIUM confidence (official docs)
- [GitHub REST API: Starring](https://docs.github.com/en/rest/activity/starring) — `PUT /user/starred/{owner}/{repo}` to star, `DELETE` to unstar, HIGH confidence
- [GitHub REST API: Forks](https://docs.github.com/en/rest/repos/forks) — `POST /repos/{owner}/{repo}/forks` to fork, HIGH confidence
- [X-Frame-Options / CSP frame-ancestors](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/X-Frame-Options) — confirms github.com cannot be iframed, HIGH confidence
- [NN/g Comparison Tables](https://www.nngroup.com/articles/comparison-tables/) — winner highlighting and tooltip UX patterns, MEDIUM confidence
- [Smashing Magazine: Feature Comparison Table Design](https://www.smashingmagazine.com/2017/08/designing-perfect-feature-comparison-table/) — comparison UX patterns

---

*Feature research for: RepoVault v1.0 Polishing — embedded GitHub views, dashboard filters, trending actions, comparison improvements*
*Researched: 2026-03-15*
