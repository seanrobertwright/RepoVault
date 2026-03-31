# GitHub Frontend Proxy — Phase 1 Design Spec

## Overview

Transform RepoVault into a complete GitHub frontend proxy with power-user dashboard features. Phase 1 covers the foundational infrastructure (Sub-project 0), full code browsing (Sub-project 1), and search/navigation (Sub-project 6).

**Approach**: Incremental migration. Upgrade the platform piece by piece while keeping the app functional throughout. Each sub-project builds on the last without breaking existing features. New code uses new patterns; existing code migrates as touched.

**Full roadmap**: See `docs/github-frontend-proxy-roadmap.md` for all 9 sub-projects.

---

## Sub-Project 0: Core Platform

### 0.1 Unified GitHub Client

**File**: `src/lib/github-client.ts`

Create a single Octokit instance per request with throttling and retry:

```ts
import { Octokit } from 'octokit';
import { throttling } from '@octokit/plugin-throttling';
import { retry } from '@octokit/plugin-retry';

const ThrottledOctokit = Octokit.plugin(throttling, retry);

export function createGitHubClient(token: string): Octokit {
  return new ThrottledOctokit({
    auth: token,
    throttle: {
      onRateLimit: (retryAfter, options, octokit, retryCount) => {
        if (retryCount < 2) return true; // retry twice
      },
      onSecondaryRateLimit: (retryAfter, options, octokit, retryCount) => {
        if (retryCount < 1) return true;
      },
    },
  });
}
```

Type-safe responses via `@octokit/openapi-types`:

```ts
import type { Endpoints } from '@octokit/openapi-types';
type RepoResponse = Endpoints['GET /repos/{owner}/{repo}']['response']['data'];
```

### 0.2 Route Handler Middleware

**File**: `src/lib/with-github-session.ts`

```ts
export function withGitHubSession(
  handler: (req: NextRequest, octokit: Octokit) => Promise<NextResponse>
) {
  return async (req: NextRequest) => {
    const session = await auth() as SessionWithToken;
    if (!session?.accessToken) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const octokit = createGitHubClient(session.accessToken);
    return handler(req, octokit);
  };
}
```

Existing routes migrate one-by-one. No big bang replacement.

### 0.3 GraphQL Support

**Directory**: `src/lib/graphql/`

Add `@octokit/graphql` for features that require it. Generate TypeScript types from GitHub's GraphQL schema using `graphql-codegen`.

Store queries as `.graphql` files with co-located generated types. Used for: Discussions, Projects v2, PR review decisions, contribution graphs, pinned repos, sponsors.

### 0.4 Cache Architecture

**Layer 1 — In-memory LRU**: Replace `Map` + manual eviction in `github-cache.ts` with `lru-cache` package. Expand from 100 to 1,000 entries.

**Layer 2 — ETags**: Already implemented. Consolidate so all GitHub fetches route through `cachedGitHubFetch`.

**Layer 3 — SQLite persistent cache**: New Prisma model:

```prisma
model GithubCache {
  url        String   @id
  etag       String?
  data       String
  userId     String
  fetchedAt  DateTime
  expiresAt  DateTime
  @@index([expiresAt])
  @@index([userId])
}
```

**How the three layers interact**:
1. Request arrives → check in-memory LRU (Layer 1)
2. If miss → check SQLite (Layer 3). If found and not expired, populate LRU and return
3. If miss or expired → make GitHub API call with stored ETag (Layer 2). If 304: refresh timestamps, return cached data (free — no rate limit cost). If 200: update all three layers
4. On cold start: bulk-load SQLite cache into LRU so first requests are instant
5. Write-through: every cache update writes to both LRU and SQLite (SQLite write is async/non-blocking)
6. Stale-while-revalidate: if data is stale but within 4x TTL, serve immediately and revalidate in background

### 0.5 Client-Side State Management

**TanStack Query v5** for server state:
- All GitHub API data fetched via `useQuery` / `useMutation`
- Query key hierarchy: `['repo', owner, name]`, `['tree', owner, name, sha]`, etc.
- Stale times by data type: repo metadata 5min, PR lists 2min, file trees 30min
- Mutations auto-invalidate related queries

**Zustand** for UI state:
- Per-feature stores: `useViewerStore`, `useDashboardStore`, `useSettingsStore`
- Persist preferences to localStorage via `zustand/middleware/persist`
- Used for: sidebar state, selected tab, theme, active branch in viewer

**nuqs** for URL state:
- Typed URL search params for filter state
- Replaces manual `useSearchParams` parsing
- Enables bookmarkable/shareable filtered views

### 0.6 Route Restructuring

Add `(viewer)` route group for full-screen code browsing:

```
app/
  (dashboard)/              # existing — sidebar layout
    ...existing routes
  (viewer)/                 # new — full-screen layout, no sidebar
    [owner]/
      [repo]/
        layout.tsx          # repo header + tab nav, fetches repo metadata
        page.tsx            # repo overview (README + about)
        tree/[[...path]]/page.tsx   # directory browser
        blob/[[...path]]/page.tsx   # file viewer
        commits/page.tsx
        branches/page.tsx
  (auth)/
    login/page.tsx
```

The `(viewer)` layout provides: repo header with stats, tab navigation (Code | Issues | PRs | Actions | Settings), branch selector, clone dropdown.

### 0.7 Auth Scope Expansion

Current: `read:user repo`

Add: `read:discussion`, `read:org`, `workflow`

Future phases will add `notifications` (Sub-project 7) and other scopes as needed.

Update the provider config in `src/lib/auth.ts`. Users will be prompted to re-authorize on next login.

### 0.8 Middleware Fix

Update `src/middleware.ts` matcher to cover actual page routes instead of the non-existent `/dashboard/*` path. Guard: `/`, `/repos`, `/collections`, `/projects`, `/trending`, `/scout`, `/settings`, `/tags`, `/compare`, and `/:owner/:repo` viewer routes.

### 0.9 New Dependencies

```
octokit
@octokit/plugin-throttling
@octokit/plugin-retry
@octokit/openapi-types
@tanstack/react-query
zustand
nuqs
lru-cache
```

---

## Sub-Project 1: Code Browser

### 1.1 Route Structure

```
(viewer)/[owner]/[repo]/
  layout.tsx                    # Repo header + tab navigation
  page.tsx                      # Overview (README + about sidebar)
  tree/[[...path]]/page.tsx     # Directory browser
  blob/[[...path]]/page.tsx     # File viewer
  commits/page.tsx              # Commit history (filterable by ?path=)
  branches/page.tsx             # Branch/tag list
```

### 1.2 Repo Layout

**Component**: `(viewer)/[owner]/[repo]/layout.tsx`

Server component that fetches repo metadata once via Octokit. Passes data through React context to all child pages.

**Header elements**:
- Owner avatar + `owner/repo` breadcrumb (links back to dashboard)
- Star/fork/watch counts with action buttons
- Tab navigation: Code | Issues | Pull Requests | Actions | Settings
- Branch/tag selector dropdown
- Clone dropdown (HTTPS/SSH/CLI — reuse existing `CloneDropdown`)
- "Open on GitHub" link

Branch stored in URL path: `tree/main/src/components` — first segment after `tree/` is the branch. Default branch from repo metadata.

### 1.3 File Tree Browser

**Route**: `tree/[[...path]]/page.tsx`

**Data**: `GET /repos/{owner}/{repo}/git/trees/{sha}?recursive=1` — single call for entire tree. TanStack Query with 30-min stale time.

**Rendering**:
- Build tree structure client-side from flat array
- Virtualized with `@tanstack/react-virtual` for repos with 10k+ files
- Single-child directory collapse (e.g., `src/components/` as one row)
- File-type icons by extension
- Click directory → navigate to `tree/{branch}/{path}`
- Click file → navigate to `blob/{branch}/{path}`

**Layout**: Two-column — file tree sidebar (~250px, resizable) + content area (directory listing or README preview for current directory).

### 1.4 File Viewer

**Route**: `blob/[[...path]]/page.tsx`

**Syntax highlighting**: Shiki, server-side in RSC.
- `createHighlighter()` singleton at module level
- `codeToHtml()` with line numbers
- Line linking via URL hash (`#L42`, `#L42-L55`) with client-side scroll + highlight
- Click line number → update URL hash

**File size handling**:
- Under 1MB: Contents API → base64 decode → Shiki highlight
- 1-100MB: Raw media type fetch → display with truncation warning
- Over 100MB: metadata only + download link
- Binary: images rendered inline, others show download button

**Header bar**: File path breadcrumb, size, line count, language badge, Raw button, Download button, Blame button, History button, "Edit on GitHub" link.

### 1.5 Blame View

Toggle on blob view via "Blame" button. Fetches commit history for the file path. Renders as a gutter column showing commit SHA, author, and date for each line group.

Data: `GET /repos/{owner}/{repo}/commits?path={path}&per_page=100`

### 1.6 GitHubViewerPane Integration

The existing slide-over panel's "Code" tab gets an upgrade:
- Directory navigation stays in panel (quick peek)
- File click shows preview in panel
- "Open full view" button navigates to `/{owner}/{repo}/blob/{branch}/{path}`
- Smooth transition: quick peek in panel → deep dive in full viewer

### 1.7 Commit History Per File

`/commits?path={filePath}` query param scopes commits page to a single file. Reuses existing commits tab pattern but filtered.

### 1.8 New Dependencies

```
shiki
@tanstack/react-virtual
```

---

## Sub-Project 6: Search & Navigation

### 6.1 Command Palette

**Library**: `cmdk` — global overlay mounted in root layout, available on every page.

**Modes**:

| Prefix | Mode | Data Source |
|--------|------|-------------|
| _(none)_ | Navigation | Recently visited (localStorage, ~20 items) + starred repos |
| `#` | Issues/PRs | `/search/issues` (scoped to current repo if in viewer) |
| `@` | Users/Repos | `/search/users` + `/search/repositories` |
| `/` | Files | Cached tree from TanStack Query (in repo context) |
| `>` | Commands | Static registry, context-filtered |

**Scope management**:
- In `(viewer)/[owner]/[repo]`: auto-scope to that repo
- `Tab` narrows scope, `Backspace` expands
- Scope shown as a dismissible badge/pill in the input (e.g., `owner/repo x`). Clicking `x` or pressing `Backspace` removes the scope and searches globally.

**Recency**: Last 20 visited repos/pages in localStorage ring buffer. Appear first in empty-state palette. Updated on every route navigation.

### 6.2 Global Search Page

**Route**: `/search?q={query}&type={repos|code|issues|prs|users|commits}`

**Tabs**: Each hits a different search endpoint with shared query string.

| Tab | Endpoint | Rate Limit |
|-----|----------|------------|
| Repositories | `/search/repositories` | 30/min |
| Code | `/search/code` | 9/min |
| Issues | `/search/issues?q=type:issue` | 30/min |
| Pull Requests | `/search/issues?q=type:pr` | 30/min |
| Users | `/search/users` | 30/min |
| Commits | `/search/commits` | 30/min |

**Filter sidebar**: Language, stars range, date range, sort, license, topics. Each filter appends qualifiers to `q` via nuqs.

**Pagination**: Page-based with TanStack Query. "1,000 result limit" notice when exceeded.

**Code search**: 500ms debounce, 5-min cache stale time. Rate limit indicator (remaining requests / reset time) shown as a small badge in the search page header, updated from `x-ratelimit-remaining` response headers.

### 6.3 Context-Aware Search Bar

Search input in top navigation (both layouts):
- `(dashboard)`: searches globally
- `(viewer)/[owner]/[repo]`: auto-scopes to current repo (shown as scope pill)
- User can remove scope pill to search globally from any context
- Typing opens dropdown with top 5 instant suggestions (debounced)
- `Enter` → full `/search` page
- Click suggestion → navigate directly

### 6.4 Enhanced Trending

Extend existing `/trending` page:
- Spoken language filter dropdown
- "Developers" tab (simulated via user search or scrape)
- Time range toggle: Daily / Weekly / Monthly
- Keep existing "For You" AI Scout section
- Topic-based explore section with browsable topic cards

### 6.5 Explore Page

**Route**: `/explore`

Data from `github/explore` repo (cached daily in SQLite):
- Featured topics grid (with logos, descriptions, repo counts)
- Click topic → `/search?q=topic:{slug}&type=repos`
- Curated collections from `github/explore/collections/`

### 6.6 Markdown Rendering Upgrade

Extend existing `react-markdown` setup:
- **Mermaid**: Detect ` ```mermaid ` blocks, render with `mermaid` library (dynamic import)
- **KaTeX**: Detect `$...$` and `$$...$$`, render with `katex` (dynamic import)
- **GitHub alerts**: Style `> [!NOTE]`, `> [!WARNING]` as cyberpunk-themed callout boxes

In Phase 1, applies to: README viewer (Sub-project 1) and blob viewer for `.md` files (Sub-project 1). Future sub-projects (Issues, PRs) will inherit these renderers automatically since they share the same markdown pipeline.

### 6.7 Breadcrumb Navigation

Breadcrumb component in `(viewer)` layout:

```
Dashboard > owner/repo > src > components > Button.tsx
```

Each segment clickable, navigates to that level. In `(dashboard)`, shows current section path.

### 6.8 Keyboard Shortcuts

Global handler in root layout:

| Shortcut | Action |
|----------|--------|
| `Ctrl+K` / `Cmd+K` | Command palette |
| `?` | Shortcuts help modal |
| `g d` | Go to dashboard |
| `g t` | Go to trending |
| `g s` | Go to scout |
| `/` | Focus search bar |
| `Escape` | Close overlay/modal |

Chord-based (`g` then `d` within 500ms). Disabled when focused in input/textarea.

### 6.9 New Dependencies

```
cmdk
mermaid
katex
```

---

## Cross-Cutting Concerns

### Cyberpunk Theme Continuity

All new pages and components follow the existing design system:
- Background: `#0a0a14` (near-black with blue tint)
- Primary accent: `#ff2d95` (pink/magenta)
- Secondary accent: `#00f0ff` (cyan)
- Tertiary: `#b44dff` (purple), `#39ff14` (green), `#ff6e27` (orange)
- Text: `#e0e0ff` (primary), `#8888aa` (muted)

### Performance

- Streaming SSR with `<Suspense>` boundaries per data-dependent section
- Dynamic imports for heavy components (Shiki highlighter, Mermaid, KaTeX, cmdk)
- Virtual rendering for large lists (file trees, search results)
- Code splitting automatic via App Router (per-page bundles)

### Rate Limit Strategy

- All fetches through Octokit with auto-throttling
- ETag conditional requests (304s don't count against rate limit)
- SQLite cache prevents redundant fetches across restarts
- TanStack Query stale times prevent redundant fetches within sessions
- Rate limit indicator visible in the UI header

### Migration Strategy

No existing feature breaks during implementation:
1. Add new dependencies and infrastructure files
2. Add `(viewer)` route group (no existing routes affected)
3. Migrate existing API routes to Octokit one-by-one as touched
4. Migrate existing client components to TanStack Query as touched
5. Existing `useEffect` + `fetch` patterns continue working during migration

---

*Design approved: 2026-03-20*
*Based on research from 10 parallel agents covering GitHub REST API, GraphQL API, AI/Copilot features, security, search, architecture patterns, and current codebase analysis*
