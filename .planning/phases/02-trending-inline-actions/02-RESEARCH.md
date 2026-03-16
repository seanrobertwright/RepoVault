# Phase 2: Trending Inline Actions - Research

**Researched:** 2026-03-15
**Domain:** GitHub REST API (star/fork operations), React optimistic UI patterns, Next.js API routes
**Confidence:** HIGH

## Summary

This phase adds inline star, fork, and compare-shortcut buttons to trending repo cards. The core technical challenges are: (1) batch-checking star/fork status for multiple repos on page load, (2) implementing optimistic updates with rollback for star toggling, (3) creating new API routes that operate on GitHub fullName (owner/repo) instead of Prisma IDs, and (4) building a toast notification system and fork confirmation dialog from scratch.

The existing codebase already has working star/fork API routes (`/api/repos/[id]/star` and `/api/repos/[id]/fork`) that demonstrate the exact GitHub API patterns needed -- the new routes simply skip the Prisma lookup and accept `fullName` directly. The `githubFetch()` utility in `src/lib/github.ts` handles auth headers and rate limit detection, and the `GitHubApiError` class already carries `rateLimitReset` for the rate-limit toast requirement.

**Primary recommendation:** Create `/api/github/star` and `/api/github/fork` routes that accept `fullName` in the request body, batch the status check into a single `/api/github/status` endpoint, and build the toast + confirm dialog as minimal custom components (no library needed for 3 components).

<user_constraints>

## User Constraints (from CONTEXT.md)

### Locked Decisions
- Labeled buttons with icon + text: `[ Star 1.2k ]  [ Fork 345 ]  [ Add to Compare ]`
- Positioned in horizontal bottom row at card footer
- Star button: neon yellow/gold glow (#f0c000); Fork button: cool cyan glow (#00f0ff)
- Counts displayed on the buttons themselves
- "Add to comparison" in same row with secondary/ghost styling
- Check star/fork status on page load via GitHub API
- Star button is a toggle (clicking a starred repo unstars it)
- Instant fill + count bump on star click with revert on API failure
- Fork requires confirmation dialog before executing
- After successful fork: button changes to "Forked" and becomes disabled
- Failed actions show non-blocking toast at bottom, auto-dismisses after 5s
- "Add to comparison" navigates to `/compare?add=owner/repo`
- Rate limit: disable ALL action buttons on page + toast with minutes
- Missing OAuth scopes: toast with re-auth link
- New API routes: `/api/github/star` and `/api/github/fork` (not Prisma-based)

### Claude's Discretion
- Toast component implementation (use existing or create new)
- Fork confirmation dialog styling
- Exact button sizing and spacing within cyberpunk card layout
- Loading/skeleton state for initial star/fork status check
- API error retry strategy details

### Deferred Ideas (OUT OF SCOPE)
None -- discussion stayed within phase scope

</user_constraints>

<phase_requirements>

## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| TREND-01 | User can star a trending repo with a color-styled button (optimistic update + revert on error) | GitHub PUT/DELETE /user/starred/{owner}/{repo} API verified; existing star route pattern in codebase; optimistic UI pattern documented below |
| TREND-02 | User can fork a trending repo with a color-styled button | GitHub POST /repos/{owner}/{repo}/forks API verified; fork is async on GitHub side; confirmation dialog required per user decision |
| TREND-03 | User can add a trending repo to comparison directly from trending page | Comparison page uses Prisma IDs currently; needs modification to handle `?add=owner/repo` for non-Prisma repos via GitHub API fetch |

</phase_requirements>

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Next.js | 16.1.6 | App router, API routes | Already in project |
| React | 19.2.3 | UI components, hooks | Already in project |
| lucide-react | 0.575.0 | Icons (Star, GitFork, Plus, Loader2, X, Check, AlertCircle) | Already in project |
| Tailwind CSS | 4.2.1 | Styling, animations | Already in project |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| next-auth | 5.0.0-beta.30 | Session/auth in API routes | Already in project, use `auth()` and `SessionWithToken` |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Custom toast | react-hot-toast or sonner | Adding a dependency for 1 component not justified; project has no component library |
| Custom dialog | @headlessui/react Dialog | Same -- adds dependency for 1 component; hand-built is fine for a single modal |

**Installation:**
```bash
# No new dependencies needed -- everything is already in the project
```

## Architecture Patterns

### Recommended Project Structure
```
src/
  app/
    api/
      github/
        star/route.ts          # PUT (star) / DELETE (unstar) -- accepts { fullName }
        fork/route.ts          # POST -- accepts { fullName }
        status/route.ts        # GET ?repos=owner/repo1,owner/repo2 -- batch status check
  components/
    trending/
      action-buttons.tsx       # TrendingActionButtons component
    ui/
      toast.tsx                # Toast + ToastProvider (context-based)
      confirm-dialog.tsx       # ConfirmDialog (modal with overlay)
  app/(dashboard)/
    trending/
      trending-client.tsx      # Modified: wrap in ToastProvider, add action buttons
    compare/
      compare-client.tsx       # Modified: handle ?add=owner/repo query param
```

### Pattern 1: Optimistic Star Toggle
**What:** Immediately update UI state before API response, revert on error
**When to use:** Star/unstar toggle (latency-sensitive, easily reversible)
**Example:**
```typescript
// In TrendingActionButtons component
const handleStarToggle = async () => {
  const wasStarred = starred;
  const prevCount = starCount;

  // Optimistic update
  setStarred(!wasStarred);
  setStarCount(wasStarred ? prevCount - 1 : prevCount + 1);

  try {
    const res = await fetch("/api/github/star", {
      method: wasStarred ? "DELETE" : "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fullName }),
    });
    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.error || "Failed");
    }
  } catch (err) {
    // Revert
    setStarred(wasStarred);
    setStarCount(prevCount);
    showToast({ type: "error", message: wasStarred
      ? "Failed to unstar repository. Please try again."
      : "Failed to star repository. Please try again." });
  }
};
```

### Pattern 2: Batch Status Check
**What:** Single API call to check star/fork status for all visible trending repos
**When to use:** Page load -- avoids N individual API calls
**Example:**
```typescript
// GET /api/github/status?repos=owner/repo1,owner/repo2,...
// Server-side: parallel Promise.all for star checks + one user/repos?type=forks call
// Response: { "owner/repo1": { starred: true, forked: false }, ... }
```

### Pattern 3: Toast via React Context
**What:** Context provider + portal for toast notifications
**When to use:** Any error/success feedback without blocking UI
**Example:**
```typescript
// ToastProvider wraps the trending page
// useToast() hook returns showToast({ type, message })
// Toasts render via portal at bottom-center of viewport
```

### Anti-Patterns to Avoid
- **Individual status API calls per card:** N repos = N*2 API calls (star + fork each). Use batch endpoint instead.
- **Blocking fork without confirmation:** Forks create real repos on user's account. Always confirm first.
- **Retrying on rate limit:** If 403 with rate limit, disable buttons and wait. Don't retry automatically.
- **Using existing `/api/repos/[id]/star` for trending:** Trending repos are NOT in Prisma -- these routes will always 404.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| GitHub API auth headers | Custom fetch wrapper | Existing `githubFetch()` from `src/lib/github.ts` | Already handles auth, rate limit detection, error classes |
| Rate limit detection | Custom header parsing | `GitHubApiError.rateLimitReset` field | Already parsed in `githubFetch()` |
| Number formatting | Custom formatter | `Number.toLocaleString()` | Already used in trending cards for star/fork counts |

**Key insight:** The `src/lib/github.ts` module is not directly usable in API routes (it's designed for server-side data fetching), but the new API routes should follow the same pattern: use the `githubFetch()` function or replicate its auth header + rate limit handling pattern. Actually, `githubFetch()` IS usable in API routes since they run server-side. Export it and reuse.

## Common Pitfalls

### Pitfall 1: githubFetch Only Handles GET
**What goes wrong:** The existing `githubFetch()` only does GET requests (no method parameter). Star needs PUT/DELETE, fork needs POST.
**Why it happens:** Original function was built for data fetching only.
**How to avoid:** Either extend `githubFetch()` to accept options (method, body) or create the fetch calls directly in API routes using the same header pattern. The existing star/fork routes already show the direct-fetch pattern -- follow that.
**Warning signs:** Getting 405 Method Not Allowed errors.

### Pitfall 2: Fork API is Asynchronous
**What goes wrong:** GitHub's fork endpoint returns 202 Accepted, not 201 Created. The fork may not be fully ready when the response arrives.
**Why it happens:** Forking is an async operation on GitHub's infrastructure.
**How to avoid:** Treat 202 as success. The existing fork route already handles this correctly. Don't try to verify the fork exists immediately after creation.
**Warning signs:** Getting 404 when trying to access the forked repo right after creation.

### Pitfall 3: No Batch Star-Check Endpoint
**What goes wrong:** Checking star status per-repo means N individual `GET /user/starred/{owner}/{repo}` calls (returns 204 if starred, 404 if not).
**Why it happens:** GitHub has no batch star-check endpoint.
**How to avoid:** Create a server-side `/api/github/status` route that runs checks in parallel with `Promise.allSettled()`. For 5-10 trending repos, this is acceptable. For fork status, fetch `GET /user/repos?type=forks&per_page=100` once and cross-reference by `source.full_name`.
**Warning signs:** Slow page load, rate limit exhaustion on trending page.

### Pitfall 4: Comparison Page Only Accepts Prisma IDs
**What goes wrong:** The comparison page's `CompareClient` initializes selected repos from `allRepos` (Prisma-sourced) using internal IDs. Trending repos aren't in Prisma, so `?add=owner/repo` won't match any existing repo.
**Why it happens:** Comparison was built for saved repos only.
**How to avoid:** Modify the comparison page to detect `?add=owner/repo`, fetch that repo's data from GitHub API, and add it as a temporary entry alongside Prisma repos. This requires the comparison page to handle a mixed data source.
**Warning signs:** "Add to Compare" from trending navigates but nothing appears in comparison.

### Pitfall 5: OAuth Scope for Forking
**What goes wrong:** The `repo` scope is required for forking. The project already requests `read:user repo` scope, so this should work. But if a user's token was created before the scope was added, they may lack permissions.
**Why it happens:** Token scopes are set at authorization time and don't auto-update.
**How to avoid:** Check for 403 responses from the fork endpoint and show a re-auth toast with a link to `/api/auth/signin/github`.
**Warning signs:** 403 errors on fork that aren't rate-limit related.

### Pitfall 6: Star Count Display Mismatch
**What goes wrong:** The `stargazersCount` from trending data is from GitHub search API at page-load time. After a user stars, the optimistic +1 may be off if the count changed between page load and star action.
**Why it happens:** Stale data between trending fetch and star action.
**How to avoid:** This is acceptable -- the optimistic +/-1 is good enough UX. Don't try to re-fetch the real count after each star action.

## Code Examples

### New Star API Route Pattern
```typescript
// src/app/api/github/star/route.ts
import { NextRequest, NextResponse } from "next/server";
import { auth, type SessionWithToken } from "@/lib/auth";

export async function PUT(request: NextRequest) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { fullName } = await request.json();
  // fullName = "owner/repo"
  const url = `https://api.github.com/user/starred/${fullName}`;
  const response = await fetch(url, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${session.accessToken}`,
      Accept: "application/vnd.github.v3+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Length": "0",
    },
  });
  if (!response.ok && response.status !== 204) {
    // Check rate limit
    const remaining = response.headers.get("x-ratelimit-remaining");
    const reset = response.headers.get("x-ratelimit-reset");
    if (response.status === 403 && remaining === "0") {
      return NextResponse.json(
        { error: "Rate limit exceeded", rateLimitReset: Number(reset) },
        { status: 429 }
      );
    }
    return NextResponse.json({ error: `GitHub API error: ${response.status}` }, { status: response.status });
  }
  return NextResponse.json({ starred: true });
}

// DELETE handler follows same pattern with method: "DELETE"
```

### Batch Status Check Pattern
```typescript
// src/app/api/github/status/route.ts
// GET /api/github/status?repos=owner/repo1,owner/repo2
export async function GET(request: NextRequest) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const repos = request.nextUrl.searchParams.get("repos")?.split(",") || [];

  // Check star status in parallel (204 = starred, 404 = not)
  const starResults = await Promise.allSettled(
    repos.map(async (fullName) => {
      const res = await fetch(`https://api.github.com/user/starred/${fullName}`, {
        headers: {
          Authorization: `Bearer ${session.accessToken}`,
          Accept: "application/vnd.github.v3+json",
          "X-GitHub-Api-Version": "2022-11-28",
        },
      });
      return { fullName, starred: res.status === 204 };
    })
  );

  // Check fork status: fetch user's forks and cross-reference
  const forksRes = await fetch(
    "https://api.github.com/user/repos?type=forks&per_page=100&sort=updated",
    {
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        Accept: "application/vnd.github.v3+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
    }
  );
  const userForks = forksRes.ok ? await forksRes.json() : [];
  const forkedSources = new Set(
    userForks.map((f: any) => f.source?.full_name).filter(Boolean)
  );

  // Build response map
  const status: Record<string, { starred: boolean; forked: boolean }> = {};
  for (const result of starResults) {
    if (result.status === "fulfilled") {
      const { fullName, starred } = result.value;
      status[fullName] = { starred, forked: forkedSources.has(fullName) };
    }
  }

  return NextResponse.json(status);
}
```

### Comparison Page Add-from-Trending Pattern
```typescript
// In compare-client.tsx, handle ?add=owner/repo
const addRepo = searchParams.get("add"); // e.g., "facebook/react"
useEffect(() => {
  if (addRepo && !allRepos.some(r => r.fullName === addRepo)) {
    // Fetch from GitHub API and add as temporary repo
    fetch(`/api/github/repo?fullName=${encodeURIComponent(addRepo)}`)
      .then(res => res.json())
      .then(data => {
        // Add to local state as a temporary comparison entry
      });
  }
}, [addRepo]);
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| GitHub API v3 headers | `X-GitHub-Api-Version: 2022-11-28` | 2022 | Must include version header |
| `application/vnd.github.v3+json` | Same (still valid) | Stable | No change needed |
| Fork returns 201 | Fork returns 202 (async) | Long-standing | Must treat 202 as success |

**Deprecated/outdated:**
- Nothing relevant is deprecated for this phase's API usage.

## Open Questions

1. **Comparison page for non-Prisma repos**
   - What we know: Comparison page currently only works with Prisma-stored repos (uses internal IDs)
   - What's unclear: How much refactoring is needed to add a GitHub-fetched repo as a temporary comparison entry
   - Recommendation: Create a lightweight `/api/github/repo` endpoint that returns `CompareRepoData`-shaped data for a GitHub fullName, and modify `CompareClient` to merge it into `allRepos` state on mount

2. **Rate limit budget**
   - What we know: Batch status check uses N+1 API calls (N star checks + 1 fork list fetch) per page load
   - What's unclear: If user has many forks, the fork list may need pagination
   - Recommendation: Cap at `per_page=100` for fork check. If user has 100+ forks, the cross-reference may miss some. Acceptable tradeoff for a personal tool. Could also cache status briefly in sessionStorage.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | None currently installed |
| Config file | none -- see Wave 0 |
| Quick run command | N/A |
| Full suite command | N/A |

### Phase Requirements -> Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| TREND-01 | Star button toggles, optimistic update + revert on error | integration (manual) | Manual browser test | N/A |
| TREND-02 | Fork button with confirmation, disabled after success | integration (manual) | Manual browser test | N/A |
| TREND-03 | Compare button navigates to /compare?add=owner/repo and repo loads | integration (manual) | Manual browser test | N/A |

### Sampling Rate
- **Per task commit:** `npm run build` (type checking + build verification)
- **Per wave merge:** `npm run build && npm run lint`
- **Phase gate:** Manual browser testing of all 3 requirements

### Wave 0 Gaps
- No test framework is installed in this project. Given it is a personal tool with no existing tests, adding a test framework is out of scope for this phase.
- Build verification (`npm run build`) serves as the primary automated check.

## Sources

### Primary (HIGH confidence)
- Existing codebase: `src/app/api/repos/[id]/star/route.ts` -- working star/unstar pattern
- Existing codebase: `src/app/api/repos/[id]/fork/route.ts` -- working fork pattern
- Existing codebase: `src/lib/github.ts` -- `githubFetch()`, `GitHubApiError`, rate limit handling
- Existing codebase: `src/app/(dashboard)/trending/trending-client.tsx` -- current card layout
- Existing codebase: `src/app/(dashboard)/compare/compare-client.tsx` -- comparison page structure

### Secondary (MEDIUM confidence)
- [GitHub REST API: Starring](https://docs.github.com/en/rest/activity/starring) -- PUT/DELETE /user/starred/{owner}/{repo}, GET for check
- [GitHub REST API: Forks](https://docs.github.com/en/rest/repos/forks) -- POST /repos/{owner}/{repo}/forks, 202 async behavior

### Tertiary (LOW confidence)
- Fork status batch check via /user/repos?type=forks cross-reference -- inferred pattern, not from official docs example

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH -- no new dependencies, everything already in project
- Architecture: HIGH -- existing patterns for star/fork API routes, clear codebase conventions
- Pitfalls: HIGH -- verified through existing code analysis and GitHub API docs
- Comparison integration: MEDIUM -- requires non-trivial changes to comparison page to handle non-Prisma repos

**Research date:** 2026-03-15
**Valid until:** 2026-04-15 (stable -- GitHub API and project stack are not changing)
