# Phase 3: Embedded GitHub Views - Research

**Researched:** 2026-03-16
**Domain:** GitHub REST API integration, ETag caching, Next.js API routes, React tab components
**Confidence:** HIGH

## Summary

This phase adds Issues, Pull Requests, and Commits tabs to the existing `GitHubViewerPane` component, backed by new API routes with ETag conditional request caching. The existing codebase provides strong patterns to follow: the tab system in `GitHubViewerPane.tsx` (line 29, `type Tab`), the tab component pattern in `ReadmeViewer.tsx`, and the API route pattern in `github-info/route.ts`. The GitHub REST API endpoints needed are well-documented and straightforward.

The primary technical challenge is implementing the ETag caching layer server-side. GitHub's API returns an `ETag` header on every response; sending it back via `If-None-Match` on subsequent requests yields a `304 Not Modified` that does NOT count against rate limits. This must be implemented as server-side in-memory cache (the API routes run on the Next.js server), with a 5-minute staleness window per the user's decision.

**Primary recommendation:** Build a shared `GitHubCachedFetch` utility in `src/lib/github-cache.ts` that wraps `githubFetch` with ETag storage and conditional request logic, then create three new API routes (`/api/github/issues`, `/api/github/pulls`, `/api/github/commits`) that use it, and three new tab components that consume those routes.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- **Issues tab:** Compact list -- one line per issue with state badge (green dot = open, purple dot = closed), title, label chips, and relative age
- **Issues filter:** Open/Closed toggle buttons at top of list with counts (e.g., "Open (12)" / "Closed (45)"), defaults to Open
- **PRs tab:** Compact list -- state badge (open/merged/closed with distinct colors), PR title, source branch name, relative age
- **Commits tab:** Compact list -- short SHA (7 chars), commit message (first line only), author name, relative date
- All three tabs use consistent compact list styling within the cyberpunk theme
- New tabs added to **GitHubViewerPane only** -- the simpler `repo-viewer-pane.tsx` stays unchanged
- Existing `type Tab` extended from `"readme" | "code" | "about"` to include `"issues" | "prs" | "commits"`
- **All repos get tabs** -- including external/starred repos the user doesn't own. GitHub's API allows reading public repo data regardless of ownership
- **Empty/error states:** Styled empty message ("No issues found" or "Couldn't load data -- View on GitHub") with a fallback link to the corresponding GitHub page
- **Page size:** 25 items initially per tab, with a "Load more" button at bottom to fetch next page
- ETag conditional requests for Issues/PRs/Commits API calls -- scoped to viewer tabs only, existing API calls unchanged
- Cache staleness window: 5 minutes -- cached data served for 5 min, then revalidated via ETag conditional request (304 = serve cache, 200 = update cache)
- **Rate limit UX:** When remaining quota drops below ~10%, show a warning banner in the viewer: "Rate limit low -- data may be stale. Resets in X min." Stop new fetches and serve cached data only
- **Contextual action buttons per tab:** Issues tab -> "+ New Issue" button, PRs tab -> "+ New PR" button -- each opens the correct GitHub page in a new tab
- **Individual items are clickable:** Clicking an issue/PR/commit title opens the detail page on GitHub in a new tab
- **Global "Open on GitHub" link** in the viewer header bar, always visible regardless of active tab

### Claude's Discretion
- Cache storage implementation (in-memory Map vs alternative)
- Exact PR state badge colors (open/merged/closed)
- Loading skeleton design for tab content
- "Load more" button styling
- Tab ordering within the viewer
- Rate limit percentage threshold tuning

### Deferred Ideas (OUT OF SCOPE)
None -- discussion stayed within phase scope.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| VIEW-01 | User can view a list of issues with open/closed state badges in the repo viewer | GitHub Issues API (`GET /repos/{owner}/{repo}/issues`), state badges, filter toggle |
| VIEW-02 | User can view a list of pull requests with state badges in the repo viewer | GitHub Pulls API (`GET /repos/{owner}/{repo}/pulls`), merged_at for merge detection |
| VIEW-03 | User can view commit history (SHA, message, author, date) in the repo viewer | GitHub Commits API (`GET /repos/{owner}/{repo}/commits`), compact display |
| VIEW-06 | Viewer uses hybrid approach -- custom cyberpunk UI for reads, links out to GitHub for writes/complex operations | "+ New Issue"/"+New PR" buttons link to GitHub, item titles link to GitHub detail pages |
| VIEW-07 | GitHub API responses are cached with ETag conditional requests to manage rate limits | ETag/If-None-Match caching layer, 5-min staleness window, rate limit banner |
</phase_requirements>

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Next.js | 16.1.6 | App Router API routes | Already in use; API routes at `/api/github/*` |
| React | 19.2.3 | Tab components with hooks | Already in use; useState/useEffect pattern established |
| lucide-react | 0.575.0 | Icons for tabs, badges, buttons | Already in use throughout viewer |
| Tailwind CSS | 4.2.1 | Cyberpunk theme styling | Already in use; consistent with existing viewer |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| next-auth | 5.0.0-beta.30 | Auth + GitHub token extraction | Already in use via `auth()` and `SessionWithToken` |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| In-memory Map cache | Redis/external store | Overkill for single-user personal tool; Map resets on server restart but that's fine with 5-min staleness |
| Server-side ETag cache | Client-side SWR/react-query | Client can't store ETags across page navigations; server-side is simpler and matches existing API route pattern |

**Installation:**
```bash
# No new packages needed -- everything is already installed
```

## Architecture Patterns

### Recommended Project Structure
```
src/
├── lib/
│   └── github-cache.ts         # NEW: ETag caching utility
├── app/api/github/
│   ├── issues/route.ts          # NEW: Issues API route with caching
│   ├── pulls/route.ts           # NEW: Pull requests API route with caching
│   └── commits/route.ts         # NEW: Commits API route with caching
├── components/github-viewer/
│   ├── GitHubViewerPane.tsx     # MODIFIED: Extended Tab type + new tab buttons
│   ├── IssuesTab.tsx            # NEW: Issues list component
│   ├── PullRequestsTab.tsx      # NEW: PR list component
│   └── CommitsTab.tsx           # NEW: Commits list component
```

### Pattern 1: ETag Conditional Request Cache
**What:** Server-side in-memory Map storing `{ etag, data, fetchedAt }` keyed by request URL. On cache hit within staleness window, return cached data. On stale cache, send `If-None-Match` header; 304 = serve cache (free rate-limit), 200 = update cache.
**When to use:** All three new API routes.
**Example:**
```typescript
// src/lib/github-cache.ts
interface CacheEntry {
  etag: string;
  data: unknown;
  fetchedAt: number;
  rateLimitRemaining?: number;
  rateLimitReset?: number;
}

const cache = new Map<string, CacheEntry>();
const STALE_MS = 5 * 60 * 1000; // 5 minutes

export async function cachedGitHubFetch(
  url: string,
  token: string
): Promise<{ data: unknown; rateLimitRemaining: number; rateLimitReset: number }> {
  const entry = cache.get(url);
  const now = Date.now();

  // Fresh cache -- serve immediately
  if (entry && (now - entry.fetchedAt) < STALE_MS) {
    return {
      data: entry.data,
      rateLimitRemaining: entry.rateLimitRemaining ?? 5000,
      rateLimitReset: entry.rateLimitReset ?? 0,
    };
  }

  // Stale or no cache -- make conditional request
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github.v3+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (entry?.etag) {
    headers["If-None-Match"] = entry.etag;
  }

  const response = await fetch(url, { headers });

  const remaining = parseInt(response.headers.get("x-ratelimit-remaining") || "5000", 10);
  const reset = parseInt(response.headers.get("x-ratelimit-reset") || "0", 10);

  if (response.status === 304 && entry) {
    // Not modified -- update freshness timestamp
    entry.fetchedAt = now;
    entry.rateLimitRemaining = remaining;
    entry.rateLimitReset = reset;
    return { data: entry.data, rateLimitRemaining: remaining, rateLimitReset: reset };
  }

  if (!response.ok) {
    // Handle rate limit and other errors
    throw new Error(`GitHub API error: ${response.status}`);
  }

  const data = await response.json();
  const etag = response.headers.get("etag") || "";

  cache.set(url, {
    etag,
    data,
    fetchedAt: now,
    rateLimitRemaining: remaining,
    rateLimitReset: reset,
  });

  return { data, rateLimitRemaining: remaining, rateLimitReset: reset };
}
```

### Pattern 2: Tab Component Pattern (following ReadmeViewer.tsx)
**What:** Client component with `useState` for data/loading/error, `useEffect` to fetch from API route on mount, loading skeleton, error state, empty state.
**When to use:** All three new tab components.
**Example:**
```typescript
// Pattern from ReadmeViewer.tsx -- each tab follows this structure
interface IssuesTabProps {
  owner: string;
  name: string;
}

export function IssuesTab({ owner, name }: IssuesTabProps) {
  const [issues, setIssues] = useState<Issue[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"open" | "closed">("open");
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [rateLimitWarning, setRateLimitWarning] = useState<string | null>(null);

  useEffect(() => {
    fetchIssues();
  }, [owner, name, filter]);

  // ... fetch logic calling /api/github/issues?owner=X&repo=Y&state=open&page=1&per_page=25
}
```

### Pattern 3: API Route Pattern (following /api/github/repo/route.ts)
**What:** Next.js App Router GET handler using `auth()` for session, extracting GitHub token, calling GitHub API via cached fetch, returning normalized JSON with rate limit headers.
**When to use:** All three new API routes.
**Example:**
```typescript
// Pattern from /api/github/repo/route.ts
export async function GET(request: NextRequest) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const owner = request.nextUrl.searchParams.get("owner");
  const repo = request.nextUrl.searchParams.get("repo");
  const state = request.nextUrl.searchParams.get("state") || "open";
  const page = request.nextUrl.searchParams.get("page") || "1";
  const perPage = request.nextUrl.searchParams.get("per_page") || "25";

  const url = `https://api.github.com/repos/${owner}/${repo}/issues?state=${state}&per_page=${perPage}&page=${page}&sort=updated`;
  const { data, rateLimitRemaining, rateLimitReset } = await cachedGitHubFetch(url, session.accessToken);

  return NextResponse.json({
    items: data, // normalized
    rateLimitRemaining,
    rateLimitReset,
  });
}
```

### Anti-Patterns to Avoid
- **Fetching all pages at once:** The existing `fetchAllPages()` in `github.ts` fetches everything. For viewer tabs, use single-page fetches with "Load more" pagination to avoid rate limit exhaustion.
- **Client-side GitHub API calls:** All GitHub API calls must go through server-side API routes to protect the access token and leverage server-side caching.
- **Shared cache across users:** Since this is a personal tool with single user, global cache Map is fine. But key by URL (which includes owner/repo) to avoid data mixing if multi-user were ever added.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Relative time display | Custom time formatting | Extract shared `formatTimeAgo` from `repo-card.tsx` | Already duplicated in 2 places; share it |
| ETag caching | Per-route caching logic | Shared `cachedGitHubFetch` utility | DRY; consistent behavior across 3 routes |
| Rate limit detection | Per-route rate limit parsing | Include in `cachedGitHubFetch` return value | Rate limit headers come from every GitHub response |
| Issue/PR state badges | Custom badge components | Shared `StateBadge` component | Same dot+color pattern used across issues and PRs |

**Key insight:** The caching layer is the most impactful piece -- build it once as a utility, and all three API routes become thin wrappers.

## Common Pitfalls

### Pitfall 1: Issues API Returns Pull Requests
**What goes wrong:** GitHub's `GET /repos/{owner}/{repo}/issues` endpoint returns BOTH issues AND pull requests. Every PR is also an issue.
**Why it happens:** GitHub's data model treats PRs as a special type of issue.
**How to avoid:** Filter out items that have a `pull_request` key in the response. Items with `pull_request: { url: "..." }` are PRs, not issues.
**Warning signs:** Issue count in tab doesn't match GitHub's issue count; PRs appear in both tabs.

### Pitfall 2: ETag Cache Key Must Include Query Parameters
**What goes wrong:** Caching by URL path only causes `?state=open&page=1` and `?state=closed&page=2` to share a cache entry.
**Why it happens:** Using only the path portion of the URL as cache key.
**How to avoid:** Use the full URL including query string as the cache key.
**Warning signs:** Switching between Open/Closed shows wrong data; loading page 2 shows page 1 data.

### Pitfall 3: PR Merged State Not in State Field
**What goes wrong:** PRs show as "closed" when they were actually merged. GitHub's PR `state` field is only "open" or "closed" -- merged PRs have `state: "closed"` + `merged_at: "2024-..."`.
**Why it happens:** The `state` query parameter only accepts `open`, `closed`, or `all`. Merged is not a state filter.
**How to avoid:** Check `merged_at !== null` to distinguish merged from closed. For the filter, use `state=all` and detect merged client-side, OR just show open/closed and mark merged ones with a different badge.
**Warning signs:** No "merged" badge ever appears; all merged PRs show as closed.

### Pitfall 4: Rate Limit Remaining Decreases Per-Request
**What goes wrong:** Showing rate limit warning based on a single response's headers might be stale by the time user sees it.
**Why it happens:** Each API call returns current remaining count, but opening 3 tabs fires 3 requests rapidly.
**How to avoid:** Return `rateLimitRemaining` and `rateLimitReset` in every API response. Client tracks the lowest remaining seen across all responses. Show warning when below threshold (~500 of 5000 for authenticated users, i.e., ~10%).
**Warning signs:** Warning appears too late; rate limit exhausted before warning shows.

### Pitfall 5: 404 vs 403 for External Repos
**What goes wrong:** Previous context notes that issues/PRs tabs return 404 (not 403) for some repos.
**Why it happens:** Private repos the user doesn't have access to return 404 (GitHub hides their existence).
**How to avoid:** Per the user's decision, ALL repos get tabs. Public repos (including starred external repos) will work fine -- GitHub allows reading public repo issues/PRs/commits without ownership. Only truly private repos will 404. Handle 404 gracefully with "Couldn't load data -- View on GitHub" fallback.
**Warning signs:** External repos showing empty lists or errors.

## Code Examples

### GitHub Issues API Response Shape
```typescript
// GET /repos/{owner}/{repo}/issues?state=open&per_page=25&page=1&sort=updated
interface GitHubIssue {
  id: number;
  number: number;
  title: string;
  state: "open" | "closed";
  html_url: string;
  created_at: string;
  updated_at: string;
  labels: Array<{
    id: number;
    name: string;
    color: string;     // hex without # prefix, e.g. "d73a4a"
  }>;
  user: {
    login: string;
    avatar_url: string;
  };
  pull_request?: {     // PRESENT = this is a PR, not an issue
    url: string;
  };
}
```

### GitHub Pull Requests API Response Shape
```typescript
// GET /repos/{owner}/{repo}/pulls?state=open&per_page=25&page=1&sort=updated
interface GitHubPullRequest {
  id: number;
  number: number;
  title: string;
  state: "open" | "closed";
  merged_at: string | null;  // non-null = merged
  html_url: string;
  created_at: string;
  updated_at: string;
  head: {
    ref: string;             // source branch name
  };
  user: {
    login: string;
    avatar_url: string;
  };
}
```

### GitHub Commits API Response Shape
```typescript
// GET /repos/{owner}/{repo}/commits?per_page=25&page=1
interface GitHubCommit {
  sha: string;              // full SHA; display first 7 chars
  html_url: string;
  commit: {
    message: string;        // full message; display first line only
    author: {
      name: string;
      date: string;         // ISO 8601
    };
  };
  author: {                 // GitHub user (may be null if not linked)
    login: string;
    avatar_url: string;
  } | null;
}
```

### Rate Limit Response Headers
```typescript
// Available on every GitHub API response
const remaining = parseInt(response.headers.get("x-ratelimit-remaining") || "5000", 10);
const limit = parseInt(response.headers.get("x-ratelimit-limit") || "5000", 10);
const reset = parseInt(response.headers.get("x-ratelimit-reset") || "0", 10);
// reset is Unix timestamp in seconds

// Threshold for warning: 10% of limit
const LOW_THRESHOLD = Math.floor(limit * 0.1); // 500 for authenticated users
```

### Link Header Pagination Detection
```typescript
// GitHub returns Link header for pagination
// <https://api.github.com/repos/X/Y/issues?page=2>; rel="next", <...>; rel="last"
// The existing parseNextPageUrl() in github.ts already handles this
const linkHeader = response.headers.get("link");
const hasMore = linkHeader?.includes('rel="next"') ?? false;
```

### Cyberpunk Badge Colors (consistent with theme)
```typescript
// Issue state badges
const ISSUE_BADGE = {
  open: { color: "#39ff14", label: "Open" },      // neon green
  closed: { color: "#b44dff", label: "Closed" },   // purple
};

// PR state badges (Claude's discretion -- recommended)
const PR_BADGE = {
  open: { color: "#39ff14", label: "Open" },        // neon green
  merged: { color: "#b44dff", label: "Merged" },    // purple (matches GitHub)
  closed: { color: "#ff2d95", label: "Closed" },    // pink/magenta
};
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `fetchAllPages()` for all data | Single-page fetch + "Load more" | This phase | Prevents rate limit exhaustion |
| No caching on GitHub API calls | ETag conditional requests | This phase | 304 responses are rate-limit-free |
| Direct GitHub API from client | Server-side API routes with caching | Phase 1 (established) | Token protection + server cache |

**Deprecated/outdated:**
- None relevant to this phase. The GitHub REST API v3 with `2022-11-28` version header is current.

## Open Questions

1. **Cache eviction strategy for in-memory Map**
   - What we know: Map grows as users browse different repos. Each entry is small (~5-50KB of JSON).
   - What's unclear: Whether unbounded growth matters for a personal tool.
   - Recommendation: Use a simple LRU-like approach -- delete oldest entries when Map exceeds ~100 keys. Low priority since server restarts clear cache anyway.

2. **Pagination UX for filter switches**
   - What we know: Switching Open/Closed filter on Issues resets to page 1.
   - What's unclear: Should we preserve loaded items when switching back?
   - Recommendation: Reset to page 1 on filter change. Simpler, avoids stale data confusion.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | None detected -- no test files or test config in project |
| Config file | none -- see Wave 0 |
| Quick run command | N/A |
| Full suite command | N/A |

### Phase Requirements -> Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| VIEW-01 | Issues list renders with state badges | manual-only | Manual: open viewer, click Issues tab | N/A |
| VIEW-02 | PR list renders with state badges | manual-only | Manual: open viewer, click PRs tab | N/A |
| VIEW-03 | Commits list shows SHA, message, author, date | manual-only | Manual: open viewer, click Commits tab | N/A |
| VIEW-06 | Write actions link to GitHub | manual-only | Manual: click "+ New Issue", verify GitHub opens | N/A |
| VIEW-07 | ETag caching works, 304s don't burn rate limit | manual-only | Manual: open tab, wait 5 min, re-open, check network tab for 304 | N/A |

**Justification for manual-only:** No test framework is configured in this project. All prior phases were verified manually. Setting up a test framework is outside this phase's scope.

### Sampling Rate
- **Per task commit:** Manual smoke test -- open viewer for a repo, verify tab works
- **Per wave merge:** Check all 3 tabs + rate limit banner + "Load more" pagination
- **Phase gate:** All 5 success criteria from ROADMAP verified manually

### Wave 0 Gaps
- No test infrastructure exists. All verification is manual, consistent with prior phases.

## Sources

### Primary (HIGH confidence)
- `src/components/github-viewer/GitHubViewerPane.tsx` -- Existing tab system, `type Tab`, component structure (602 lines)
- `src/components/github-viewer/ReadmeViewer.tsx` -- Tab component pattern to follow (266 lines)
- `src/lib/github.ts` -- Existing `githubFetch()`, `parseNextPageUrl()`, `GitHubApiError` (339 lines)
- `src/app/api/github/repo/route.ts` -- API route pattern with auth (82 lines)
- `src/app/api/repos/[id]/github-info/route.ts` -- Another API route pattern (95 lines)
- `src/lib/auth.ts` -- `requireAuth()`, `SessionWithToken` type (96 lines)

### Secondary (MEDIUM confidence)
- [GitHub REST API Best Practices - Conditional Requests](https://docs.github.com/rest/guides/best-practices-for-using-the-rest-api) -- Verified: 304 responses do not count against rate limits when Authorization header is included
- [GitHub REST API Issues endpoint](https://docs.github.com/en/rest/issues/issues?apiVersion=2022-11-28) -- Endpoint parameters and response shape
- [GitHub REST API Pulls endpoint](https://docs.github.com/en/rest/pulls/pulls?apiVersion=2022-11-28) -- PR state model, merged_at field
- [GitHub REST API Commits endpoint](https://docs.github.com/en/rest/commits/commits?apiVersion=2022-11-28) -- Commit response shape

### Tertiary (LOW confidence)
- None.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH -- all libraries already in use, no new dependencies
- Architecture: HIGH -- follows established patterns in codebase, GitHub API is well-known
- Pitfalls: HIGH -- Issues-contain-PRs and merged-state are well-documented gotchas
- Caching: HIGH -- ETag conditional requests are officially documented by GitHub

**Research date:** 2026-03-16
**Valid until:** 2026-04-16 (stable domain, no fast-moving dependencies)
