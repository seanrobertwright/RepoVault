# Challenge Report: Feature 3 (Repo Comparison Dashboard) & Cross-Feature Integration Review

**Reviewer:** Challenger Agent
**Date:** 2026-03-13
**Scope:** Feature 3 specific issues + integration review of all 3 features together

---

## Table of Contents
1. [Feature 3: Data Accuracy Challenges](#1-feature-3-data-accuracy-challenges)
2. [Feature 3: Chart Implementation Challenges](#2-feature-3-chart-implementation-challenges)
3. [Feature 3: UX Issues](#3-feature-3-ux-issues)
4. [Feature 3: Edge Cases](#4-feature-3-edge-cases)
5. [Cross-Feature: Navigation & Information Architecture](#5-cross-feature-navigation--information-architecture)
6. [Cross-Feature: Database Schema](#6-cross-feature-database-schema)
7. [Cross-Feature: Performance Impact](#7-cross-feature-performance-impact)
8. [Cross-Feature: Theme Consistency](#8-cross-feature-theme-consistency)
9. [Cross-Feature: User Workflow](#9-cross-feature-user-workflow)
10. [Must Fix Before Merge](#must-fix-before-merge)
11. [Cross-Feature Integration Checklist](#cross-feature-integration-checklist)
12. [Recommended Feature Interconnections](#recommended-feature-interconnections)

---

## 1. Feature 3: Data Accuracy Challenges

### 1.1 Stale Snapshot Data — Severity: CRITICAL

The `Repo` model in `prisma/schema.prisma` stores `stargazersCount`, `forksCount`, and `openIssuesCount` as static integers that are only updated during import sync (`src/app/api/import/stars/route.ts`). A comparison dashboard showing stale numbers from weeks ago would be misleading and undermine trust.

**Evidence:** The import route (`src/app/api/import/stars/route.ts`, lines 24-72) only updates repo data when the user manually triggers a sync. There is no background refresh, no TTL-based staleness check, and no timestamp indicating when the metrics were last fetched from GitHub.

**Fix suggestions:**
- Add a `metricsUpdatedAt` field to the `Repo` model to track freshness
- When a comparison is initiated, check if any selected repo has `metricsUpdatedAt` older than e.g., 1 hour, and fetch fresh data from the GitHub API before rendering
- Display a "last updated X ago" indicator on each repo in the comparison view
- Add a "Refresh data" button on the comparison page itself

### 1.2 `lastActivityAt` Is `pushed_at`, Not Commit Activity — Severity: HIGH

In `src/lib/github.ts` (line 163), `lastActivityAt` is set from `repo.pushed_at`. The GitHub `pushed_at` field updates on any push event (including tag pushes, bot pushes, etc.) and does not reflect meaningful commit activity frequency. A comparison chart showing "activity timelines" based on this would be inaccurate.

**Fix suggestions:**
- For the comparison feature, consider fetching the actual commit activity from `GET /repos/{owner}/{repo}/stats/commit_activity` (returns weekly commit counts for the last year)
- Alternatively, use `GET /repos/{owner}/{repo}/commits?per_page=1` and check the date of the most recent human commit
- Clearly label the metric as "Last Push" rather than "Last Activity"

### 1.3 Missing Critical Comparison Metrics — Severity: HIGH

The current `Repo` schema lacks fields essential for meaningful comparison:
- **Contributors count** — not stored; requires `GET /repos/{owner}/{repo}/contributors`
- **Commit frequency** — not stored; requires `/stats/commit_activity` or `/stats/participation`
- **Weekly download/clone stats** — requires `/traffic/clones` (and repo owner permissions)
- **License type** — not stored; important when comparing repos for adoption
- **Size (KB)** — not stored; available from GitHub API `size` field
- **Watchers count** — not stored; `watchers_count` from GitHub API
- **Topics/tags from GitHub** — not stored; `topics` array from GitHub API

**Fix suggestions:**
- Add `license`, `sizeKb`, `watchersCount`, and `topics` fields to the Repo model
- For comparison-only data (contributors, commit frequency), fetch on-demand when a comparison is created rather than persisting
- Create a dedicated `src/lib/github.ts` function like `fetchRepoComparisonMetrics(token, owner, repo)` that fetches the additional data needed

---

## 2. Feature 3: Chart Implementation Challenges

### 2.1 SVG Radar Chart Accessibility — Severity: HIGH

Pure SVG radar charts present significant accessibility issues:
- Screen readers cannot interpret SVG path data meaningfully
- Color-only differentiation between repos fails for colorblind users
- No keyboard interaction for exploring data points

**Fix suggestions:**
- Add `<title>` and `<desc>` elements to all SVG chart elements
- Include `role="img"` and `aria-label` on the SVG root with a text description of the comparison
- Provide a tabular data fallback (visually hidden but screen-reader accessible, or togglable)
- Use patterns/textures in addition to colors for differentiating repos
- Add `aria-live="polite"` regions that announce chart data changes

### 2.2 Extreme Value Differences — Severity: MEDIUM

Comparing repos with vastly different metrics (e.g., 1 star vs. 128,000 stars for `vercel/next.js`) will make radar/bar charts useless — the smaller repo's data becomes invisible.

**Fix suggestions:**
- Use logarithmic scaling for star/fork counts when the ratio exceeds a threshold (e.g., 100x)
- Normalize values to percentages of the maximum in each dimension
- Display a warning banner when values have extreme disparity: "Note: Metrics are shown on a logarithmic scale due to large differences"
- Consider rank-based comparison (e.g., "Repo A is ranked #452 by stars; Repo B is #12,340") as an alternative view

### 2.3 Color Contrast on Dark Background — Severity: MEDIUM

The existing neon palette from `src/app/globals.css` defines 6 accent colors. For comparing up to 4 repos, the likely choices are:
- `--neon-pink: #ff2d95` on `--background: #0a0a14` — contrast ratio ~5.2:1 (passes AA)
- `--neon-cyan: #00f0ff` on `--background: #0a0a14` — contrast ratio ~8.5:1 (passes AAA)
- `--neon-purple: #b44dff` on `--background: #0a0a14` — contrast ratio ~3.7:1 (**fails AA for small text**)
- `--neon-green: #39ff14` on `--background: #0a0a14` — contrast ratio ~8.9:1 (passes AAA)

**The neon purple fails WCAG AA** (requires 4.5:1 for normal text). If used as a chart line/area color with text labels, this is a compliance issue.

**Fix suggestions:**
- Lighten `--neon-purple` for chart use to at least `#c580ff` (contrast ~5.1:1)
- Ensure chart legends and data labels use colors that pass AA minimum
- Test all 4 comparison colors against both `--background` and `--background-card: #16162a`
- Add an alternative high-contrast mode for charts

### 2.4 Chart Animation Performance — Severity: LOW

CSS/SVG animations on complex radar charts with 4 datasets can cause jank on lower-end devices, especially with the existing glow/shadow effects used throughout the app (e.g., `box-shadow`, `drop-shadow`, `text-shadow` in `globals.css` lines 52-58).

**Fix suggestions:**
- Use `will-change: transform` on animated chart elements
- Use `requestAnimationFrame` for JS-driven animations rather than CSS transitions on SVG paths
- Prefer `transform` and `opacity` for animations (GPU-composited) over path morphing
- Add `prefers-reduced-motion` media query to disable chart animations
- Consider providing a "static" mode that skips animation entirely

---

## 3. Feature 3: UX Issues

### 3.1 Repo Selection Mechanism — Severity: CRITICAL

There is no clear path for how users select 2-4 repos for comparison. The existing UI patterns do not support multi-select:
- `RepoCard` (`src/components/dashboard/repo-card.tsx`) renders as a `<Link>` that navigates to the detail page — there is no checkbox or selection state
- `RepoGrid` (`src/components/dashboard/repo-grid.tsx`) is a simple grid of cards with no multi-select mode
- The `SearchBar` component only filters the current view

**Fix suggestions:**
- **Option A (Recommended):** Add a "Compare" toggle mode to the dashboard. When active, repo cards show checkboxes. A floating bottom bar shows "X of 4 selected — Compare" with the ability to deselect
- **Option B:** On the `/compare` page, provide a search dropdown that queries `/api/repos` with autocomplete, letting users search and add repos one at a time
- **Option C:** Allow users to start comparison from a repo detail page (`/repos/[id]`) with an "Add to comparison" button, building up a comparison set stored in `localStorage` or URL state
- Whichever approach: clearly communicate the 2-4 repo limit with a disabled state when at max

### 3.2 Comparing Repos Not in User's Collection — Severity: HIGH

Users may want to compare repos they found in Trending/AI Matches (`src/app/(dashboard)/trending/trending-client.tsx`) or repos they discovered externally. Currently, only repos imported by the user exist in the database.

**Fix suggestions:**
- Allow the comparison feature to accept GitHub `fullName` strings (e.g., `facebook/react`) as well as internal repo IDs
- For external repos, fetch data on-demand from the GitHub API using `src/lib/github.ts`
- Add a "Search GitHub" option alongside "Search My Repos" in the comparison repo selector
- Store comparison results (but not the external repos themselves) in the `Comparison` model

### 3.3 Shareable Comparison URLs — Severity: MEDIUM

The feature specifies shareable URLs, but this raises questions:

**Issues:**
- If the URL contains internal repo IDs (`/compare?repos=clxyz123,clxyz456`), non-users cannot resolve these
- If it contains GitHub repo names (`/compare?repos=vercel/next.js,facebook/react`), data must be fetched dynamically
- Authentication: Can non-authenticated users view a comparison? The middleware (`src/middleware.ts`) only protects `/dashboard` paths, so `/compare` would be accessible, but API routes checking `session.user.id` would fail

**Fix suggestions:**
- Use GitHub `fullName` in comparison URLs: `/compare?repos=vercel/next.js,facebook/react`
- For non-authenticated users viewing a shared URL, use unauthenticated GitHub API calls (60 req/hr rate limit) or display cached/snapshot data
- Consider generating a short shareable slug (stored in DB) that maps to the full comparison: `/compare/abc123`
- Add Open Graph meta tags for shared comparison links so they preview well on social media

### 3.4 Mobile Responsive Design — Severity: MEDIUM

Side-by-side comparison of 4 repos is fundamentally hostile to mobile viewports. The current layout (`src/components/layout/app-shell.tsx`) uses a sidebar + main content area. On mobile with the sidebar collapsed, there's roughly 320-375px of width — 4 columns would be ~80px each.

**Fix suggestions:**
- On mobile (< 768px), switch from side-by-side columns to a stacked card layout
- Use a horizontal swipe/carousel between repo cards on mobile
- Limit comparison to 2 repos on mobile, or show a "best viewed on desktop" notice
- The comparison table should use a sticky first column (metric names) with horizontal scroll for repo data

---

## 4. Feature 3: Edge Cases

### 4.1 Repos with Missing Data — Severity: MEDIUM

The `Repo` model allows `null` for: `description`, `language`, `homepage`, `lastActivityAt`, `latestRelease`, `latestReleaseAt`, `notes`, `thumbnailUrl`. A comparison chart with multiple null dimensions would look broken.

**Evidence:** In `prisma/schema.prisma` lines 67-80, many fields are nullable. The `RepoCard` already handles this (line 106: `repo.description || "No description"`), but a chart cannot render "No description" as a data point.

**Fix suggestions:**
- For nullable string fields in comparison tables, show "N/A" with muted styling
- For nullable numeric-adjacent fields (no language = no "language ecosystem" metric), omit that dimension from the radar chart rather than showing zero
- Display a notice: "Some metrics are unavailable for [repo name]"
- For `lastActivityAt: null`, show "Unknown" rather than rendering a zero-length activity bar

### 4.2 Deleted Repos in Saved Comparisons — Severity: MEDIUM

If a user saves a comparison and later deletes one of the repos from their vault (or the repo is deleted from GitHub), the comparison breaks.

**Fix suggestions:**
- Use `onDelete: SetNull` on the Comparison-to-Repo relationship (rather than `Cascade`) so the comparison survives but with a gap
- When loading a saved comparison, check if all referenced repos still exist. If any are missing, show a degraded view: "1 of 3 repos in this comparison is no longer available"
- Alternatively, store a snapshot of repo metrics at comparison-creation time so the comparison is self-contained and survives repo deletion

### 4.3 Comparing Repos of Vastly Different Purposes — Severity: LOW

Users might compare a CLI tool (few stars, no forks) with a web framework (many stars, many forks). The comparison is technically valid but potentially misleading.

**Fix suggestions:**
- This is not something to block, but consider adding a "Category" or "Type" indicator (CLI tool, library, framework, app) that helps users contextualize the comparison
- Surface the GitHub topics/tags to help users understand what each repo is for
- Add a disclaimer: "These repos serve different purposes — metrics may not be directly comparable"

---

## 5. Cross-Feature: Navigation & Information Architecture

### 5.1 Sidebar Overcrowding — Severity: HIGH

The current sidebar (`src/components/layout/sidebar.tsx`, lines 22-30) already has 7 items:
1. Dashboard
2. Trending Repos
3. Collections
4. Tags
5. All Repos
6. Terminal
7. Settings

Adding 2 more features (AI Scout Chat + Compare) brings it to 9 items. The GitHub Viewer Pane (Feature 1) is a slide-out panel, so it doesn't add a nav item, but could add a toggle button.

**Fix suggestions:**
- **Group navigation items** into sections with visual separators:
  - **Discover**: Dashboard, Trending, AI Scout
  - **Organize**: Collections, Tags, All Repos
  - **Tools**: Compare, Terminal, Settings
- Use collapsible groups that remember state in `localStorage`
- Consider moving Terminal and Settings to a bottom-anchored section (Settings is already near the bottom conceptually, but Terminal could be too)
- For the GitHub Viewer Pane, add a persistent toggle in the top-right of the main content area rather than the sidebar

### 5.2 Feature Discoverability — Severity: MEDIUM

Three new features launching simultaneously may overwhelm users. There is no onboarding flow, feature tour, or contextual hints.

**Fix suggestions:**
- Add contextual "Compare these repos" buttons on the dashboard when 2+ repos are visible
- Add "Ask AI Scout about similar repos" on repo detail pages
- Add "View on GitHub" panel trigger on repo cards (for Feature 1)
- Consider a first-time-user banner: "New! Compare repos side-by-side, chat with AI Scout, and browse GitHub repos in-app"

---

## 6. Cross-Feature: Database Schema

### 6.1 New Models & Migration Compatibility — Severity: HIGH

Three features will each add models to `prisma/schema.prisma`:
- **Feature 1 (GitHub Viewer):** Likely no new models (fetches on-demand)
- **Feature 2 (AI Scout Chat):** `ChatSession`, `ChatMessage` models with `userId` FK
- **Feature 3 (Comparison):** `Comparison` model with a many-to-many relationship to `Repo`

**Potential issues:**
- SQLite (the current database — `prisma/schema.prisma` line 7: `provider = "sqlite"`) has limited ALTER TABLE support. Complex migrations may require table recreation
- If Feature 2 and Feature 3 branches both modify `schema.prisma` independently, merge conflicts are guaranteed (Prisma schema files are not easily auto-mergeable)
- The `User` model will need new relations added by both features (`chatSessions`, `comparisons`)

**Fix suggestions:**
- Coordinate schema changes: create a single migration branch that adds all new models at once
- Consider adding all new relations to `User` in one PR to avoid conflicts
- Test migration on a copy of production data before merging
- Use `prisma migrate diff` to preview changes before applying

### 6.2 Missing Unified "Save Repo" Pattern — Severity: MEDIUM

Currently, repos enter the system only through `src/app/api/import/stars/route.ts` and `src/app/api/import/forks/route.ts`. But all 3 features introduce new ways users discover repos:
- **Feature 1:** Browsing GitHub repos in the viewer pane
- **Feature 2:** AI Scout suggesting repos in chat
- **Feature 3:** Comparing repos (possibly external ones)

Each feature would need its own "add to vault" logic, leading to duplication.

**Fix suggestions:**
- Create a shared utility `src/lib/repo-utils.ts` with a function like `upsertRepoFromGitHub(token, fullName, userId, source)` that all features call
- Normalize the `source` field to include new values: `"ai-scout"`, `"comparison"`, `"viewer"` in addition to `"star"`, `"fork"`, `"manual"`
- This function should handle the upsert logic currently duplicated in the import routes

---

## 7. Cross-Feature: Performance Impact

### 7.1 API Route Proliferation — Severity: MEDIUM

Current API routes (13 files):
- `/api/auth/[...nextauth]`
- `/api/collections/`, `/api/collections/[id]/`, `/api/collections/[id]/repos/`
- `/api/import/forks/`, `/api/import/releases/`, `/api/import/stars/`
- `/api/repos/`, `/api/repos/[id]/`, `/api/repos/[id]/collections/`, `/api/repos/[id]/notes/`, `/api/repos/[id]/tags/`, `/api/repos/[id]/thumbnail/`
- `/api/repos/import/`, `/api/repos/releases/`
- `/api/settings/claude-login/`
- `/api/tags/`
- `/api/trending/`

Three new features could add 8-12 more routes:
- Feature 1: `/api/github/readme/`, `/api/github/tree/`, `/api/github/file/`
- Feature 2: `/api/chat/`, `/api/chat/[id]/`, `/api/chat/[id]/messages/`
- Feature 3: `/api/compare/`, `/api/compare/[id]/`

**Fix suggestions:**
- This is manageable but ensure consistent patterns: all routes should use auth checks (note: `GET /api/repos` at `src/app/api/repos/route.ts` line 7 has auth commented out with `// TODO: auth check`)
- Document the API surface in a central location
- Consider rate limiting on AI-related routes (chat + trending)

### 7.2 Bundle Size Concerns — Severity: MEDIUM

Current dependencies are lean (see `package.json`): just Next.js, Prisma, NextAuth, and Lucide icons. The three features will significantly increase client-side bundle size:

- **Feature 1 (GitHub Viewer):** Markdown renderer (e.g., `react-markdown` + `remark-gfm` + `rehype-highlight` = ~150KB gzipped), syntax highlighting for code files (~100-500KB depending on language support)
- **Feature 2 (AI Scout Chat):** Chat UI components, potentially streaming response handling, markdown rendering for AI responses
- **Feature 3 (Comparison):** SVG chart library or custom SVG code, animation libraries

**Fix suggestions:**
- Use `next/dynamic` with `{ ssr: false }` for heavy components (markdown renderer, chart components, chat UI)
- Share the markdown rendering dependency between Feature 1 (README display) and Feature 2 (AI chat responses) — do not install two different markdown libraries
- For SVG charts in Feature 3, prefer hand-rolled SVG over a full chart library (D3.js alone is ~75KB gzipped). The codebase already uses custom CSS/SVG patterns
- Measure bundle size before and after with `next build --analyze` (requires `@next/bundle-analyzer`)

### 7.3 GitHub API Rate Limiting — Severity: HIGH

The existing `src/lib/github.ts` handles rate limits (lines 96-111) but only for 403 responses. With three features all hitting the GitHub API:
- Feature 1: fetches README, file tree, file contents per repo viewed
- Feature 2: AI Scout may trigger GitHub searches
- Feature 3: comparison could fetch fresh data for 2-4 repos simultaneously

A user actively using all three features could easily exhaust the 5,000 req/hr authenticated rate limit.

**Fix suggestions:**
- Add a centralized rate limit tracker in `src/lib/github.ts` that reads `x-ratelimit-remaining` from every response and exposes it to the UI
- Show a "GitHub API: X/5000 requests remaining" indicator in the app (perhaps in the sidebar footer)
- Implement request coalescing: if two features request data for the same repo, deduplicate
- Add caching with a short TTL (5-15 minutes) for GitHub API responses, especially for README content and file trees

---

## 8. Cross-Feature: Theme Consistency

### 8.1 Color Palette Coherence — Severity: MEDIUM

The existing theme (`src/app/globals.css`) defines 6 neon colors. Current usage:
- **Pink (`#ff2d95`):** Borders, stars, source indicators, scrollbar
- **Cyan (`#00f0ff`):** Active nav items, CTAs, links, hover states
- **Purple (`#b44dff`):** Fork indicators, AI integration, tags
- **Green (`#39ff14`):** Release indicators, terminal theme
- **Orange (`#ff6e27`):** Archive warnings, currently underused
- **Yellow (`#f0ff00`):** Defined but not used in any component

Feature-specific colors already in use:
- **Trending page** uses `#ff8c00` (amber/orange, NOT the theme orange `#ff6e27`) — see `src/app/(dashboard)/trending/trending-client.tsx` line 50. This is a **theme violation** that already exists.

**Fix suggestions:**
- Assign each feature a primary accent from the existing palette:
  - Feature 1 (GitHub Viewer): Cyan (`#00f0ff`) — already associated with external links/GitHub
  - Feature 2 (AI Scout Chat): Orange (`#ff6e27`) — fix the trending page to use this instead of `#ff8c00`
  - Feature 3 (Comparison): Yellow (`#f0ff00`) — currently unused, gives it a distinct identity
- Add glow variants for any new primary colors used (matching the pattern in `globals.css` lines 21-23)
- Ensure all new components use CSS variables rather than hardcoded hex values (the existing codebase inconsistently uses both)

### 8.2 Hardcoded Colors vs CSS Variables — Severity: LOW

Existing components use hardcoded hex values everywhere (e.g., `text-[#e0e0ff]`, `bg-[#16162a]`, `border-[#ff2d95]/20`). While CSS variables are defined in `globals.css`, the Tailwind classes reference hex codes directly. This makes theming changes painful.

**Fix suggestions:**
- For new feature components, prefer Tailwind theme colors: `text-foreground`, `bg-background-card`, `border-neon-pink/20` (as defined in the `@theme inline` block, lines 29-43)
- This is not blocking for the current features but should be established as a pattern going forward

---

## 9. Cross-Feature: User Workflow

### 9.1 Disconnected Feature Experiences — Severity: HIGH

The three features, as described, operate in isolation. A user who discovers repos via AI Scout has no way to directly compare them, and a user viewing a comparison has no way to open the GitHub Viewer for a specific repo.

**Current flow gaps:**
1. Trending page (`/trending`) shows recommended repos with "View on GitHub" buttons that link externally — no "Add to Vault" or "Compare" action
2. Repo detail page (`/repos/[id]`) shows repo info but has no "Compare with..." action
3. No way to pass repos between features

**Fix suggestions:** See [Recommended Feature Interconnections](#recommended-feature-interconnections) below.

### 9.2 Auth Inconsistency Across Routes — Severity: HIGH

Some API routes check auth, others have it commented out:
- `GET /api/repos` (`src/app/api/repos/route.ts`, lines 6-9): Auth is **TODO/commented out** — any unauthenticated request can list all repos in the database
- `GET /api/repos/[id]` (`src/app/api/repos/[id]/route.ts`, line 9): Auth is **TODO/commented out**
- `PATCH /api/repos/[id]` (same file, line 40): Auth is **TODO/commented out**
- `GET /api/trending` (`src/app/api/trending/route.ts`, line 12): Auth **is checked**
- `POST /api/import/stars` (`src/app/api/import/stars/route.ts`, line 13): Auth **is checked**

This is a **security vulnerability** that exists today and would be compounded by new feature routes.

**Fix suggestions:**
- **Before adding any new routes:** Fix all existing TODO auth checks
- Create an auth middleware helper: `export async function requireAuth()` that returns session or throws, to avoid repeating the pattern
- Ensure comparison and chat routes are properly authenticated
- If shareable comparison URLs need to work without auth, explicitly design a public route pattern (e.g., `/api/public/compare/[slug]`)

---

## Must Fix Before Merge

These items are **blockers** that must be addressed before any of the 3 features ship:

| # | Issue | Severity | Section |
|---|-------|----------|---------|
| 1 | **Auth checks missing on existing API routes** (`/api/repos`, `/api/repos/[id]`) — security vulnerability that new features will inherit | CRITICAL | 9.2 |
| 2 | **Stale data in comparisons** — comparing weeks-old snapshot data without freshness indicators will produce misleading results | CRITICAL | 1.1 |
| 3 | **Repo selection mechanism undefined** — no existing UI pattern supports multi-select; this is a core UX requirement for the feature | CRITICAL | 3.1 |
| 4 | **Neon purple fails WCAG AA contrast** — if used as a chart color with text labels, this is an accessibility compliance failure | HIGH | 2.3 |
| 5 | **SVG chart accessibility** — radar charts without ARIA attributes, text alternatives, or keyboard interaction are inaccessible | HIGH | 2.1 |
| 6 | **Schema migration coordination** — 3 features adding models to `schema.prisma` independently will cause merge conflicts | HIGH | 6.1 |
| 7 | **GitHub API rate limit exhaustion** — 3 features hitting GitHub API without coordination can easily exhaust 5000 req/hr | HIGH | 7.3 |
| 8 | **Disconnected feature UX** — features operating in isolation make the product feel like 3 bolted-on tools rather than an integrated experience | HIGH | 9.1 |

---

## Cross-Feature Integration Checklist

Before shipping all 3 features, verify each item:

### Database & Schema
- [ ] All 3 features' models are defined in a single coordinated `schema.prisma` update
- [ ] Migration tested on a copy of production data
- [ ] All new models have proper `onDelete` cascade/setNull behavior defined
- [ ] `User` model has relations to `ChatSession` and `Comparison` models
- [ ] A shared `upsertRepoFromGitHub()` utility exists and is used by all features

### Authentication & Security
- [ ] ALL existing API routes have auth checks (fix the TODOs in `/api/repos` routes)
- [ ] All new API routes use a consistent `requireAuth()` helper
- [ ] Public/shareable routes (comparison URLs) are explicitly designed with limited data exposure
- [ ] Rate limiting is in place for AI chat and comparison data-refresh routes

### Navigation & Layout
- [ ] Sidebar navigation items are grouped into logical sections with separators
- [ ] The sidebar remains usable with all items (test at various viewport heights)
- [ ] The GitHub Viewer Pane (Feature 1) does not conflict with sidebar layout on small screens
- [ ] Mobile navigation tested with all 9+ nav items

### Theme & Styling
- [ ] All new components use existing CSS variables or Tailwind theme tokens
- [ ] The trending page color (`#ff8c00`) is standardized to the theme orange (`#ff6e27`)
- [ ] Chart colors all pass WCAG AA contrast requirements (4.5:1 for normal text)
- [ ] Glow/shadow effects are consistent with existing patterns
- [ ] `prefers-reduced-motion` is respected for all animations (charts, panel slides, chat typing indicators)

### Performance
- [ ] Client bundle size measured before and after all 3 features (target: < 50% increase)
- [ ] Heavy dependencies (markdown renderer, chart code) are lazy-loaded with `next/dynamic`
- [ ] Markdown rendering dependency is shared between Feature 1 (README) and Feature 2 (AI chat)
- [ ] GitHub API responses are cached with appropriate TTL
- [ ] A GitHub API rate limit indicator is visible to users
- [ ] Database queries for comparison and chat history are paginated

### Cross-Feature UX
- [ ] Users can add repos to comparison from: dashboard, repo detail page, AI Scout results, and trending page
- [ ] Users can open the GitHub Viewer Pane from: comparison view, AI Scout results, repo detail page
- [ ] Users can ask AI Scout about repos shown in a comparison
- [ ] Comparison URLs are shareable and work for non-authenticated users (with limited/cached data)
- [ ] There is a consistent "Add to Vault" button across all discovery surfaces (trending, AI Scout, comparison)

---

## Recommended Feature Interconnections

The following diagram shows how the 3 features should connect to create a cohesive experience:

```
                    +-----------------+
                    |    Dashboard    |
                    |   (Repo Grid)   |
                    +--------+--------+
                             |
              +--------------+--------------+
              |              |              |
    +---------v--+   +-------v-------+   +--v-----------+
    | AI Scout   |   | Repo Detail   |   | Comparison   |
    | Chat       |   | Page          |   | Dashboard    |
    | (Feature 2)|   | (existing)    |   | (Feature 3)  |
    +-----+------+   +-------+-------+   +------+-------+
          |                   |                  |
          |    +--------------+                  |
          |    |   GitHub Viewer Pane             |
          +--->+   (Feature 1, slide-out)  <-----+
               +----------------------------------+
```

### Specific Integration Points to Implement:

**1. Dashboard -> Comparison (Feature 3)**
- Add a "Compare" toggle button in the dashboard header (next to the Import button)
- When toggled, repo cards show selection checkboxes
- A floating action bar appears at the bottom: "2 of 4 selected — [Compare Now]"

**2. Repo Detail Page -> Comparison (Feature 3)**
- Add "Compare with..." button on `RepoDetailPanel` (`src/components/repos/repo-detail-panel.tsx`)
- Opens a modal/dropdown to search and select 1-3 more repos, then navigates to `/compare`

**3. Repo Detail Page -> GitHub Viewer (Feature 1)**
- Add "Browse Files" button next to the existing "View on GitHub" link in `RepoDetailPanel` (line 260)
- Opens the slide-out GitHub Viewer Pane pre-loaded with that repo's file tree

**4. AI Scout Chat -> Comparison (Feature 3)**
- When AI Scout recommends repos, show a "Compare These" button below the recommendation list
- Pre-populates the comparison with the recommended repos

**5. AI Scout Chat -> GitHub Viewer (Feature 1)**
- When AI Scout mentions a specific repo, render it as a clickable card
- Clicking opens the GitHub Viewer Pane for that repo

**6. AI Scout Chat -> Vault (existing)**
- Add "Save to Vault" button on each repo mentioned in AI Scout responses
- Uses the shared `upsertRepoFromGitHub()` utility

**7. Comparison Dashboard -> GitHub Viewer (Feature 1)**
- Each repo column in the comparison should have a "Browse Code" button
- Opens the GitHub Viewer Pane for that specific repo

**8. Trending Page -> Comparison (Feature 3)**
- Add checkboxes to trending repo cards
- Allow selecting 2-4 trending repos and comparing them directly

**9. Comparison Dashboard -> AI Scout (Feature 2)**
- Add "Ask AI Scout" button on the comparison page
- Pre-fills the chat with context: "I'm comparing [repo1], [repo2], [repo3]. Which one would you recommend for [my use case]?"

These interconnections transform three standalone features into a unified repo discovery and evaluation workflow: **Discover (AI Scout + Trending) -> Evaluate (Comparison + GitHub Viewer) -> Organize (Vault + Collections + Tags)**.
