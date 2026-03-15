# Architecture Research

**Domain:** GitHub repository dashboard — embedded GitHub browsing, dashboard filters, trending actions
**Researched:** 2026-03-15
**Confidence:** HIGH (based on direct codebase inspection)

## Standard Architecture

### System Overview

```
┌─────────────────────────────────────────────────────────────────────────┐
│                        Browser (Client Layer)                           │
├───────────────┬──────────────────┬──────────────────┬───────────────────┤
│  Dashboard    │  GitHubViewer    │  Trending        │  Compare          │
│  Client       │  Pane (slide-in  │  Client          │  Client           │
│  (filter +    │  panel, tabs:    │  (AI recs +      │  (side-by-side    │
│  repo grid)   │  readme/code/    │  star/fork       │  metrics, charts) │
│               │  about/issues/   │  actions)        │                   │
│               │  PRs/commits)    │                  │                   │
└───────┬───────┴────────┬─────────┴────────┬─────────┴──────────┬────────┘
        │                │                  │                    │
        ▼                ▼                  ▼                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                    Next.js API Routes  (src/app/api/)                   │
├──────────────────┬────────────────────────────────────────────────────  │
│  /api/repos/     │  /api/repos/[id]/                                    │
│  route.ts        │  ├── github-info/route.ts  (repo metadata proxy)     │
│  (list, create)  │  ├── readme/route.ts       (README proxy)            │
│                  │  ├── contents/route.ts     (file tree proxy)         │
│                  │  ├── star/route.ts         (star/unstar action)      │
│                  │  ├── fork/route.ts         (fork action)             │
│                  │  ├── notes/route.ts        (local notes CRUD)        │
│                  │  ├── tags/route.ts         (tag assoc.)              │
│                  │  ├── releases/route.ts     (release data)            │
│                  │  │                                                   │
│                  │  [NEW] issues/route.ts     (issues list proxy)       │
│                  │  [NEW] issues/[number]/    (issue detail proxy)      │
│                  │  [NEW] pulls/route.ts      (PRs list proxy)          │
│                  │  [NEW] pulls/[number]/     (PR detail proxy)         │
│                  │  [NEW] commits/route.ts    (commit history proxy)    │
│                  │  [NEW] commits/[sha]/      (commit diff proxy)       │
│                  │  [NEW] branches/route.ts   (branches list proxy)     │
├──────────────────┴────────────────────────────────────────────────────  │
│  /api/trending/route.ts   (AI recs via GitHub trending + Claude)        │
│  /api/compare/route.ts    (comparison data)                             │
└─────────────────────┬───────────────────────────────────────────────────┘
                      │
                      ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                       Service Layer  (src/lib/)                         │
├───────────────┬─────────────────┬────────────────────┬──────────────────┤
│  auth.ts      │  github.ts      │  prisma.ts         │  scout-ai.ts     │
│  (NextAuth    │  (GitHub API    │  (Prisma client    │  (Claude API     │
│  session +    │  fetch helpers, │  singleton +       │  for AI Scout    │
│  token from   │  normalizers,   │  LibSQL adapter)   │  chat)           │
│  OAuth)       │  rate limit     │                    │                  │
│               │  handling)      │                    │                  │
└───────────────┴────────┬────────┴────────────────────┴──────────────────┘
                         │
                         ▼
┌──────────────────────────────────────────────────────────────────────────┐
│                       Data Layer                                         │
├──────────────────────────────────┬───────────────────────────────────────┤
│  SQLite (local file)             │  GitHub REST API v3                   │
│  via Prisma + LibSQL adapter     │  api.github.com                       │
│  ─ User, Account, Session        │  ─ Authenticated with OAuth token     │
│  ─ Repo (cached metadata)        │  ─ Rate limit: 5000 req/hr            │
│  ─ Tag, RepoTag                  │  ─ All GitHub content is live (no     │
│  ─ Collection, RepoCollection    │    caching in DB, direct proxy)       │
│  ─ Comparison                    │                                       │
│  ─ ChatSession, ChatMessage      │                                       │
└──────────────────────────────────┴───────────────────────────────────────┘
```

### Component Responsibilities

| Component | Responsibility | Location |
|-----------|----------------|----------|
| `DashboardClient` | Repo grid, search, active filters, opens GitHubViewerPane | `(dashboard)/dashboard-client.tsx` |
| `FilterChips` | Renders active filter pills with remove buttons | `components/dashboard/filter-chips.tsx` |
| `FilterBar` (new) | Starred/forked toggles + language dropdown | `components/dashboard/filter-bar.tsx` (new) |
| `RepoGrid` | Renders repo cards in grid layout | `components/dashboard/repo-grid.tsx` |
| `GitHubViewerPane` | Slide-in panel with tabs: README, Code, About, Issues, PRs, Commits | `components/github-viewer/GitHubViewerPane.tsx` |
| `FileTreeBrowser` | Navigate directories, render file tree | `components/github-viewer/FileTreeBrowser.tsx` |
| `ReadmeViewer` | Fetch and render README markdown | `components/github-viewer/ReadmeViewer.tsx` |
| `IssuesBrowser` (new) | List issues with filters, open issue detail | `components/github-viewer/IssuesBrowser.tsx` |
| `PullRequestsBrowser` (new) | List PRs with state filter, open PR detail | `components/github-viewer/PullRequestsBrowser.tsx` |
| `CommitHistory` (new) | Paginated commit log with SHA, message, author | `components/github-viewer/CommitHistory.tsx` |
| `CommitDiff` (new) | Show unified diff for a single commit | `components/github-viewer/CommitDiff.tsx` |
| `TrendingClient` | AI-powered rec list, star/fork action buttons | `(dashboard)/trending/trending-client.tsx` |
| `Sidebar` | Navigation — remove Terminal entry | `components/layout/sidebar.tsx` |

## Recommended Project Structure

The existing structure is sound. Additions follow the same conventions:

```
src/
├── app/
│   ├── (dashboard)/
│   │   ├── page.tsx                  # Dashboard — server component, passes repos to DashboardClient
│   │   ├── dashboard-client.tsx      # Client — search, filters, viewer pane state
│   │   ├── trending/
│   │   │   ├── page.tsx
│   │   │   └── trending-client.tsx   # Add star/fork buttons here
│   │   ├── compare/
│   │   │   ├── page.tsx
│   │   │   └── compare-client.tsx
│   │   ├── terminal/                 # REMOVE entire directory
│   │   └── ...
│   └── api/
│       └── repos/
│           └── [id]/
│               ├── github-info/      # existing
│               ├── readme/           # existing
│               ├── contents/         # existing
│               ├── star/             # existing
│               ├── fork/             # existing
│               ├── issues/           # NEW — list issues
│               │   └── route.ts
│               ├── issues/[number]/  # NEW — issue detail (link-out for comments/creation)
│               │   └── route.ts
│               ├── pulls/            # NEW — list pull requests
│               │   └── route.ts
│               ├── pulls/[number]/   # NEW — PR detail
│               │   └── route.ts
│               ├── commits/          # NEW — commit history (paginated)
│               │   └── route.ts
│               ├── commits/[sha]/    # NEW — single commit diff
│               │   └── route.ts
│               └── branches/         # NEW — list branches (for CommitHistory branch picker)
│                   └── route.ts
└── components/
    ├── dashboard/
    │   ├── filter-bar.tsx            # NEW — starred/forked toggles + language picker
    │   ├── filter-chips.tsx          # existing — active filter pills
    │   ├── repo-card.tsx             # existing
    │   └── ...
    └── github-viewer/
        ├── GitHubViewerPane.tsx      # existing — add Issues, PRs, Commits tabs
        ├── FileTreeBrowser.tsx       # existing
        ├── ReadmeViewer.tsx          # existing
        ├── IssuesBrowser.tsx         # NEW
        ├── PullRequestsBrowser.tsx   # NEW
        ├── CommitHistory.tsx         # NEW
        └── CommitDiff.tsx            # NEW
```

### Structure Rationale

- **`components/github-viewer/`:** All embedded GitHub viewing lives here. Each tab in `GitHubViewerPane` maps to one component in this directory. Keeps concerns isolated and makes adding/removing tabs trivial.
- **`app/api/repos/[id]/`:** All GitHub content access is proxied through the local API — never called directly from the browser. This keeps the OAuth token server-side and allows rate limit handling and logging in one place.
- **Trending star/fork:** The star/fork actions on trending repos do NOT go through `/api/repos/[id]/star` (which requires a Prisma repo record). They need a separate route like `/api/github/star` or a query-param version. This is the one deviation from the existing pattern.

## Architectural Patterns

### Pattern 1: GitHub API Proxy (existing, extend this)

**What:** Every GitHub API call is mediated by a Next.js API route. The browser never talks to `api.github.com` directly. The server route reads the OAuth token from the session (via NextAuth), makes the upstream call, and returns normalized data.

**When to use:** All GitHub content — issues, PRs, commits, branches, diffs. Never bypass this for new features.

**Trade-offs:** Extra network hop, but keeps tokens server-side, centralizes error handling, and allows future caching without client changes.

**Example pattern (for new issues route):**
```typescript
// src/app/api/repos/[id]/issues/route.ts
export async function GET(request: NextRequest, { params }) {
  const session = await auth() as SessionWithToken;
  if (!session?.accessToken) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const repo = await prisma.repo.findUnique({ where: { id } });

  const state = request.nextUrl.searchParams.get("state") || "open";
  const page  = request.nextUrl.searchParams.get("page")  || "1";

  const res = await fetch(
    `https://api.github.com/repos/${repo.owner}/${repo.name}/issues?state=${state}&page=${page}&per_page=30`,
    { headers: { Authorization: `Bearer ${session.accessToken}`, ... } }
  );
  const data = await res.json();
  return NextResponse.json(data);
}
```

### Pattern 2: Server Component → Client Component handoff (existing, follow it)

**What:** Page-level components are React Server Components. They fetch from Prisma directly (no API round-trip), then pass serializable data as props to `"use client"` components that own interactivity and state.

**When to use:** Dashboard, repo detail, comparison pages. The server component does the auth check and DB query; the client component handles user interactions.

**Trade-offs:** Optimal for initial load (data arrives with HTML), but client-only data (GitHub live content inside the viewer pane) still fetches from the client using `useEffect` + `/api/*` routes.

**Example (existing pattern in dashboard):**
```typescript
// (dashboard)/page.tsx — Server Component
const repos = await prisma.repo.findMany({ where: { userId } });
return <DashboardClient initialRepos={repos} />;

// dashboard-client.tsx — Client Component
"use client";
export function DashboardClient({ initialRepos }) {
  const [filters, setFilters] = useState([]);
  const filteredRepos = useMemo(() => applyFilters(initialRepos, filters), [initialRepos, filters]);
  // ...
}
```

### Pattern 3: Hybrid embedded view — custom UI + link-out (new, apply to viewer)

**What:** Common read operations (list issues, view file, read commits) use the custom cyberpunk-themed UI. Write operations that are complex or rarely needed (create issue, merge PR, manage settings) open a direct `https://github.com/owner/name/...` link in a new tab.

**When to use:** Any GitHub action added to the viewer pane. Default to link-out; only build custom UI when the read-only view provides clear value.

**Trade-offs:** Reduces scope significantly. Users get the aesthetic experience for browsing; GitHub handles the write path with its full feature set.

```typescript
// IssuesBrowser.tsx — read UI is custom; "New Issue" links out
<a href={`https://github.com/${owner}/${name}/issues/new`} target="_blank">
  New Issue
</a>
```

### Pattern 4: Client-side filter state (existing, extend for dashboard filters)

**What:** Filter state lives in the client component (`DashboardClient`) as a `FilterChip[]` array. Filtering is applied in a `useMemo` over `initialRepos` (from server). No re-fetching — all filtering is in-memory.

**When to use:** Starred/forked/language filters on the dashboard. Add filter types to the existing `FilterChip["type"]` union and extend the `useMemo` logic.

**Trade-offs:** Works well for the expected scale (50-200 repos). For thousands of repos, would need server-side filtering, but that is out of scope for this local tool.

## Data Flow

### Embedded Viewer — Issues Tab (new)

```
User clicks "Issues" tab in GitHubViewerPane
    ↓
IssuesBrowser mounts, calls useEffect
    ↓
fetch("/api/repos/{id}/issues?state=open&page=1")
    ↓
API route: reads session.accessToken from NextAuth
    ↓
Proxies → api.github.com/repos/{owner}/{name}/issues
    ↓
Returns issue list JSON
    ↓
IssuesBrowser renders paginated issue list
    ↓
User clicks issue → link-out to github.com/owner/name/issues/{number}
```

### Dashboard Filter Flow (new FilterBar)

```
User toggles "Starred" in FilterBar
    ↓
FilterBar calls onFilterChange({ type: "source", label: "starred" })
    ↓
DashboardClient adds FilterChip to filters[]
    ↓
useMemo recomputes filteredRepos (source === "star" check)
    ↓
RepoGrid re-renders with filtered list
    ↓
FilterChips shows active "source: starred" chip with remove button
```

### Trending Star/Fork Action Flow (new)

```
User clicks Star on trending repo card
    ↓
TrendingClient calls fetch("/api/github/star", { owner, name, starred: true })
    ↓
API route proxies PUT → api.github.com/user/starred/{owner}/{name}
    ↓
Returns { starred: true }
    ↓
TrendingClient updates local state → button shows filled star
```

Note: Trending repos are NOT in Prisma (they are discovered, not tracked). So the star/fork actions for trending repos need a new `/api/github/star` route that takes `{ owner, name }` in the body rather than a Prisma repo `id`. This is distinct from `/api/repos/[id]/star`.

### Key Data Flows

1. **GitHub live content (README, code, issues, PRs, commits):** Always fetched live from GitHub API via server-side proxy. Never cached in SQLite. Data is fresh on every panel open.
2. **Repo metadata (stars count, forks count, language):** Stored in SQLite (`Repo` model), populated at import time. Stale by design — used for the dashboard grid. The viewer pane fetches fresh metadata via `/api/repos/[id]/github-info` when opened.
3. **Dashboard filter state:** In-memory client state only. No persistence between sessions. Applied as a `useMemo` over the server-loaded repo list.
4. **Auth token:** Flows from GitHub OAuth → NextAuth `Account.access_token` (SQLite) → server-side session → attached to GitHub API proxy calls. Never exposed to browser.

## Scaling Considerations

This is a local-only, single-user tool. Scaling is not a concern. The only resource constraint that matters is GitHub API rate limits.

| Scale | Architecture Adjustments |
|-------|--------------------------|
| 50-200 repos (target) | In-memory filtering works. No changes needed. |
| GitHub API rate limits | 5000 req/hr authenticated. Each viewer tab open makes 1-3 requests. For issues/PRs with pagination, each page = 1 request. Add `Cache-Control` headers on proxy routes to allow browser caching of GET responses. |
| File content viewing | GitHub API limits file content to 1 MB via `/repos/{owner}/{name}/contents/{path}`. Binary files return no content. Handle gracefully in FileTreeBrowser. |

## Anti-Patterns

### Anti-Pattern 1: Calling GitHub API from the Browser

**What people do:** Use `fetch("https://api.github.com/...")` directly from a `"use client"` component, passing the token via a context or local storage.

**Why it's wrong:** Exposes the OAuth token in browser devtools. Breaks if the token is short-lived or rotated. Bypasses rate limit handling.

**Do this instead:** Always proxy through `/api/repos/[id]/...` or equivalent API routes that read the token from the server-side session.

### Anti-Pattern 2: Storing GitHub Content in SQLite

**What people do:** Cache issue lists, PR data, or commit history in the local database to avoid re-fetching.

**Why it's wrong:** GitHub data changes constantly. A cached issue list becomes stale within minutes. The complexity of cache invalidation outweighs the benefit for a local personal tool.

**Do this instead:** Fetch live on each panel open. Use browser-level `Cache-Control` headers on the proxy routes (e.g., `Cache-Control: max-age=60`) for content that changes slowly (file tree, commit history). Issues and PRs should not be cached — they change frequently.

### Anti-Pattern 3: One Giant GitHubViewerPane Component

**What people do:** Add issues, PR, and commit rendering directly into `GitHubViewerPane.tsx` as inline functions or additional state.

**Why it's wrong:** `GitHubViewerPane.tsx` is already 400+ lines. Adding more makes it unmaintainable. Each tab has distinct data fetching, state, and rendering logic.

**Do this instead:** Each tab maps to its own component file in `components/github-viewer/`. `GitHubViewerPane` only manages tab switching and the slide-in animation; it renders `<IssuesBrowser>`, `<CommitHistory>`, etc. as children.

### Anti-Pattern 4: Trending Star/Fork via Existing `/api/repos/[id]/star`

**What people do:** Try to reuse the existing star route by passing a fake or temporary repo ID.

**Why it's wrong:** The existing route does `prisma.repo.findUnique({ where: { id } })` first. Trending repos are not in Prisma. The route will always return 404.

**Do this instead:** Create `/api/github/star` and `/api/github/fork` routes that accept `{ owner, name }` in the request body. These are GitHub-direct action routes for repos not tracked locally.

## Integration Points

### External Services

| Service | Integration Pattern | Notes |
|---------|---------------------|-------|
| GitHub REST API v3 | Server-side proxy via Next.js API routes. OAuth Bearer token from NextAuth session. | Rate limit: 5000 req/hr. Use `X-GitHub-Api-Version: 2022-11-28` header on all calls. |
| GitHub OAuth | NextAuth.js with GitHub provider. Token stored in `Account.access_token` in SQLite. | Token retrieved in API routes via `auth()` from `@/lib/auth`. Two retrieval patterns exist — see note below. |
| Claude API (AI Scout) | Used in `scout-ai.ts` for chat. Trending recommendations use a Python sidecar (`http://agent:8008`) — that sidecar may be absent in local dev. | Trending route should degrade gracefully when Python sidecar is unavailable. |

**Note on token retrieval inconsistency:** Some API routes use `(await auth()) as SessionWithToken` and read `session.accessToken` (cast type). Others query `prisma.account.findFirst` directly. Both work but the cast pattern is simpler. New routes should use the cast pattern consistently.

### Internal Boundaries

| Boundary | Communication | Notes |
|----------|---------------|-------|
| `GitHubViewerPane` ↔ tab components | Props: `repoId`, `owner`, `name`. Tab components are fully self-contained — they fetch their own data. | `GitHubViewerPane` does not pass fetched data down; each tab fetches independently on mount. |
| `DashboardClient` ↔ `FilterBar` (new) | Props: `onFilterChange(chip: FilterChip)`. FilterBar is stateless — parent owns filter state. | Matches existing pattern used by `FilterChips`. |
| `TrendingClient` ↔ star/fork API routes | `fetch("/api/github/star", { body: { owner, name, starred } })`. Response updates local component state only — no Prisma involvement. | Keep trending repo state local to `TrendingClient`; do not try to sync with the `Repo` table. |
| API routes ↔ `github.ts` service | API routes may call helpers from `github.ts` (e.g., `fetchTrendingRepos`) for complex multi-step operations. Simple GitHub proxy routes inline the fetch directly. | New simple proxy routes (issues, commits, PRs) should inline the fetch — no need to add service functions for straightforward pass-through calls. |

## Build Order Implications

Features have the following dependency relationships, which should inform phase ordering:

1. **Remove web terminal** (no dependencies, pure deletion — do first to clean the slate)
   - Delete `(dashboard)/terminal/page.tsx`
   - Remove Terminal nav item from `sidebar.tsx`

2. **Dashboard filters** (no GitHub API work — pure client-side state extension)
   - Add `FilterBar` component
   - Extend `DashboardClient` `useMemo` logic
   - No new API routes required

3. **Trending star/fork actions** (requires new `/api/github/star` and `/api/github/fork` routes)
   - New API routes first, then wire up buttons in `TrendingClient`

4. **Embedded GitHub — Issues and PRs** (requires new API proxy routes, then new viewer components)
   - Add `/api/repos/[id]/issues/route.ts` and `/api/repos/[id]/pulls/route.ts`
   - Build `IssuesBrowser` and `PullRequestsBrowser` components
   - Add tabs to `GitHubViewerPane`

5. **Embedded GitHub — Commits** (independent of issues/PRs, can be parallel)
   - Add `/api/repos/[id]/commits/route.ts` and `/api/repos/[id]/branches/route.ts`
   - Build `CommitHistory` component
   - Add tab to `GitHubViewerPane`

6. **Comparison UX improvements** (audit-driven — depends on what audit finds, no new external dependencies)

## Sources

- Direct codebase inspection of `/c/Projects/tp1/src/` (HIGH confidence — source of truth)
- GitHub REST API documentation: https://docs.github.com/en/rest (endpoints for issues, PRs, commits, branches)
- Next.js App Router patterns: https://nextjs.org/docs/app/building-your-application/routing/route-handlers
- Existing patterns in `src/app/api/repos/[id]/readme/route.ts`, `contents/route.ts`, `star/route.ts` (HIGH confidence — direct inspection)

---
*Architecture research for: RepoVault v1.0 Polishing — embedded GitHub views and milestone features*
*Researched: 2026-03-15*
