# Core Platform Implementation Plan

> **For agentic workers:** REQUIRED: Use lril-superpowers:subagent-driven-development (if subagents available) or lril-superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade RepoVault's infrastructure to support a full GitHub frontend proxy — unified API client, 3-layer cache, modern state management, and route restructuring.

**Architecture:** Incremental migration. New infrastructure is added alongside existing code. Existing API routes and components continue working unchanged. New patterns are adopted by new code; existing code migrates as touched.

**Tech Stack:** Octokit with throttling/retry plugins, lru-cache, TanStack Query v5, Zustand, nuqs, Prisma (SQLite)

**Spec:** `docs/superpowers/specs/2026-03-20-github-frontend-proxy-phase1-design.md` (Section 0)

---

## File Structure

### New Files

| File | Responsibility |
|------|---------------|
| `src/lib/github-client.ts` | Octokit factory with throttling + retry plugins |
| `src/lib/with-github-session.ts` | Route handler HOF for authenticated GitHub API access |
| `src/components/providers/query-provider.tsx` | TanStack Query client provider |
| `src/stores/viewer-store.ts` | Zustand store for code viewer UI state |
| `src/stores/dashboard-store.ts` | Zustand store for dashboard UI state |
| `src/app/(viewer)/[owner]/[repo]/layout.tsx` | Viewer route group layout (shell) |
| `src/app/(viewer)/[owner]/[repo]/page.tsx` | Repo overview placeholder |
| `src/app/(viewer)/layout.tsx` | Viewer top-level layout (no sidebar) |

### Modified Files

| File | Changes |
|------|---------|
| `package.json` | Add new dependencies |
| `src/lib/github-cache.ts` | Replace Map with lru-cache, add SQLite persistence layer |
| `src/lib/auth.ts` | Expand OAuth scopes |
| `src/middleware.ts` | Fix route matcher to cover actual pages |
| `src/app/layout.tsx` | Wrap with QueryProvider |
| `prisma/schema.prisma` | Add GithubCache model |
| `src/app/api/github/repo/route.ts` | Migrate to withGitHubSession + Octokit (example migration) |

---

## Chunk 1: Dependencies and GitHub Client

### Task 1: Install Dependencies

**Files:**
- Modify: `package.json`

- [ ] **Step 1: Install production dependencies**

```bash
cd E:/Projects/tp1
npm install octokit @octokit/plugin-throttling @octokit/plugin-retry @octokit/openapi-types @tanstack/react-query zustand nuqs lru-cache
```

- [ ] **Step 2: Verify installation**

```bash
npm ls octokit @tanstack/react-query zustand nuqs lru-cache
```

Expected: all packages listed without UNMET PEER DEP errors.

- [ ] **Step 3: Verify build still passes**

```bash
npm run build
```

Expected: Build succeeds with no errors from new packages.

- [ ] **Step 4: Commit**

```bash
git add package.json package-lock.json
git commit -m "chore: add core platform dependencies (octokit, tanstack-query, zustand, nuqs, lru-cache)"
```

---

### Task 2: Create GitHub Client Module

**Files:**
- Create: `src/lib/github-client.ts`

- [ ] **Step 1: Create the client factory**

```ts
// src/lib/github-client.ts
import { Octokit } from "octokit";
import { throttling } from "@octokit/plugin-throttling";
import { retry } from "@octokit/plugin-retry";
import type { Endpoints } from "@octokit/openapi-types";

const ThrottledOctokit = Octokit.plugin(throttling, retry);

export function createGitHubClient(token: string) {
  return new ThrottledOctokit({
    auth: token,
    throttle: {
      onRateLimit: (retryAfter, options, octokit, retryCount) => {
        if (retryCount < 2) return true;
        return false;
      },
      onSecondaryRateLimit: (retryAfter, options, octokit, retryCount) => {
        if (retryCount < 1) return true;
        return false;
      },
    },
  });
}

// Re-export for convenience
export type { Octokit };
export type { Endpoints };
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
npx tsc --noEmit --pretty 2>&1 | head -20
```

Expected: No errors related to `github-client.ts`. (There may be pre-existing TS issues — only check for new ones.)

- [ ] **Step 3: Commit**

```bash
git add src/lib/github-client.ts
git commit -m "feat: add unified GitHub client with Octokit throttling and retry"
```

---

### Task 3: Create Route Handler Middleware

**Files:**
- Create: `src/lib/with-github-session.ts`

- [ ] **Step 1: Create the middleware HOF**

```ts
// src/lib/with-github-session.ts
import { NextRequest, NextResponse } from "next/server";
import { auth, type SessionWithToken } from "@/lib/auth";
import { createGitHubClient, type Octokit } from "@/lib/github-client";

type GitHubRouteHandler = (
  req: NextRequest,
  octokit: Octokit,
  session: SessionWithToken
) => Promise<NextResponse>;

/**
 * HOF that wraps a route handler with GitHub session authentication.
 * Extracts the session, creates an Octokit client, and passes both to the handler.
 * Returns 401 if not authenticated.
 */
export function withGitHubSession(handler: GitHubRouteHandler) {
  return async (req: NextRequest, context?: unknown) => {
    try {
      const session = (await auth()) as SessionWithToken | null;
      if (!session?.accessToken) {
        return NextResponse.json(
          { error: "Unauthorized" },
          { status: 401 }
        );
      }
      const octokit = createGitHubClient(session.accessToken);
      return await handler(req, octokit, session);
    } catch (error) {
      if (error instanceof Response) {
        return error;
      }
      console.error("Route handler error:", error);
      return NextResponse.json(
        { error: "Internal server error" },
        { status: 500 }
      );
    }
  };
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
npx tsc --noEmit --pretty 2>&1 | grep "with-github-session" || echo "No errors"
```

- [ ] **Step 3: Commit**

```bash
git add src/lib/with-github-session.ts
git commit -m "feat: add withGitHubSession route handler middleware"
```

---

### Task 4: Migrate Example Route to New Pattern

**Files:**
- Modify: `src/app/api/github/repo/route.ts`

This demonstrates the migration pattern. One route at a time; others follow the same pattern later.

- [ ] **Step 1: Rewrite the route using withGitHubSession + Octokit**

Replace the entire content of `src/app/api/github/repo/route.ts`:

```ts
import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const fullName = req.nextUrl.searchParams.get("fullName");
  if (!fullName || typeof fullName !== "string") {
    return NextResponse.json(
      { error: "fullName parameter required" },
      { status: 400 }
    );
  }

  const [owner, name] = fullName.split("/");
  if (!owner || !name) {
    return NextResponse.json(
      { error: "fullName must be in owner/repo format" },
      { status: 400 }
    );
  }

  try {
    const { data } = await octokit.rest.repos.get({ owner, repo: name });

    const repo = {
      id: `github:${data.full_name}`,
      name: data.name,
      owner: data.owner.login,
      fullName: data.full_name,
      description: data.description || null,
      language: data.language || null,
      stargazersCount: data.stargazers_count,
      forksCount: data.forks_count,
      openIssuesCount: data.open_issues_count,
      isArchived: data.archived,
      isFork: data.fork,
      source: "github",
      url: data.html_url,
      homepage: data.homepage || null,
      lastActivityAt: data.pushed_at || null,
      latestRelease: null,
      latestReleaseAt: null,
      createdAt: data.created_at,
    };

    return NextResponse.json(repo);
  } catch (error: unknown) {
    const status = (error as { status?: number }).status;
    if (status === 404) {
      return NextResponse.json({ error: "Repository not found" }, { status: 404 });
    }
    if (status === 403) {
      return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
    }
    throw error;
  }
});
```

- [ ] **Step 2: Test the migrated route**

```bash
npm run dev
```

Open the app, navigate to a repo detail or comparison page that triggers `/api/github/repo`. Verify the data loads correctly.

- [ ] **Step 3: Verify build**

```bash
npm run build
```

- [ ] **Step 4: Commit**

```bash
git add src/app/api/github/repo/route.ts
git commit -m "refactor: migrate /api/github/repo to withGitHubSession + Octokit"
```

---

## Chunk 2: Cache Upgrade

### Task 5: Upgrade In-Memory Cache to LRU

**Files:**
- Modify: `src/lib/github-cache.ts`

- [ ] **Step 1: Replace Map with lru-cache**

Replace the cache declaration and eviction logic in `github-cache.ts`. Key changes:

Replace lines 11-12:
```ts
const MAX_CACHE_ENTRIES = 100;
```
with:
```ts
import { LRUCache } from "lru-cache";
```

Replace lines 37-38:
```ts
const cache = new Map<string, CacheEntry>();
```
with:
```ts
const cache = new LRUCache<string, CacheEntry>({
  max: 1000,
});
```

Delete the `evictOldest` function (lines 59-71).

Delete the eviction check before `cache.set` (lines 154-156):
```ts
  // Evict oldest entry if at capacity
  if (cache.size >= MAX_CACHE_ENTRIES && !cache.has(url)) {
    evictOldest();
  }
```

Update `getRateLimitInfo` to use `cache.forEach` (already works — LRUCache supports `forEach`).

- [ ] **Step 2: Verify build**

```bash
npm run build
```

- [ ] **Step 3: Test existing cached routes**

```bash
npm run dev
```

Navigate to a repo detail with Issues/PRs/Commits tabs (these use `cachedGitHubFetch`). Verify data loads.

- [ ] **Step 4: Commit**

```bash
git add src/lib/github-cache.ts
git commit -m "perf: upgrade in-memory cache to LRU with 1000-entry capacity"
```

---

### Task 6: Add SQLite Persistent Cache Model

**Files:**
- Modify: `prisma/schema.prisma`

- [ ] **Step 1: Add GithubCache model to schema**

Append to the end of `prisma/schema.prisma`:

```prisma
// GitHub API Cache (persistent across restarts)
model GithubCache {
  url       String   @id
  etag      String?
  data      String
  userId    String
  fetchedAt DateTime
  expiresAt DateTime

  @@index([expiresAt])
  @@index([userId])
}
```

- [ ] **Step 2: Generate Prisma client and run migration**

```bash
npx prisma db push
npx prisma generate
```

Expected: Schema synced, no errors.

- [ ] **Step 3: Verify build**

```bash
npm run build
```

- [ ] **Step 4: Commit**

```bash
git add prisma/schema.prisma src/generated/
git commit -m "feat: add GithubCache model for persistent API response caching"
```

---

### Task 7: Integrate SQLite Cache Layer with In-Memory Cache

**Files:**
- Modify: `src/lib/github-cache.ts`

- [ ] **Step 1: Add SQLite read-through and write-through**

Add the following imports and functions to `github-cache.ts`:

After the existing imports, add:
```ts
import { prisma } from "@/lib/prisma";
```

Add a new function after the `cachedGitHubFetch` function:

```ts
/**
 * Check SQLite cache for a URL. Returns the cached data if found and not expired.
 * Populates the in-memory LRU on hit.
 */
async function checkSqliteCache(url: string, userId: string): Promise<CacheEntry | null> {
  try {
    const row = await prisma.githubCache.findUnique({ where: { url } });
    if (!row || row.expiresAt < new Date()) return null;
    const entry: CacheEntry = {
      etag: row.etag ?? "",
      data: JSON.parse(row.data),
      fetchedAt: row.fetchedAt.getTime(),
      rateLimitRemaining: -1,
      rateLimitReset: 0,
      hasMore: false,
    };
    cache.set(url, entry);
    return entry;
  } catch {
    return null;
  }
}

/**
 * Write-through to SQLite cache. Non-blocking (fire and forget).
 */
function writeSqliteCache(url: string, entry: CacheEntry, userId: string): void {
  const expiresAt = new Date(entry.fetchedAt + STALE_MS * 4);
  prisma.githubCache.upsert({
    where: { url },
    create: {
      url,
      etag: entry.etag || null,
      data: JSON.stringify(entry.data),
      userId,
      fetchedAt: new Date(entry.fetchedAt),
      expiresAt,
    },
    update: {
      etag: entry.etag || null,
      data: JSON.stringify(entry.data),
      userId,
      fetchedAt: new Date(entry.fetchedAt),
      expiresAt,
    },
  }).catch(() => {});
}
```

- [ ] **Step 2: Update cachedGitHubFetch to accept userId and use SQLite fallback**

Update the function signature and add SQLite fallback after the in-memory check:

```ts
export async function cachedGitHubFetch(
  url: string,
  token: string,
  userId?: string
): Promise<CachedFetchResult> {
  const entry = cache.get(url);

  // Fresh in-memory hit
  if (entry && Date.now() - entry.fetchedAt < STALE_MS) {
    return {
      data: entry.data,
      rateLimitRemaining: entry.rateLimitRemaining,
      rateLimitReset: entry.rateLimitReset,
      hasMore: entry.hasMore,
    };
  }

  // SQLite fallback (if no in-memory hit and userId provided)
  if (!entry && userId) {
    const sqliteEntry = await checkSqliteCache(url, userId);
    if (sqliteEntry && Date.now() - sqliteEntry.fetchedAt < STALE_MS) {
      return {
        data: sqliteEntry.data,
        rateLimitRemaining: sqliteEntry.rateLimitRemaining,
        rateLimitReset: sqliteEntry.rateLimitReset,
        hasMore: sqliteEntry.hasMore,
      };
    }
  }
```

The rest of the function stays the same. After the `cache.set(url, ...)` line at the end (the 200 response path), add:

```ts
  // Write-through to SQLite
  if (userId) {
    writeSqliteCache(url, cache.get(url)!, userId);
  }
```

Also after the 304 path (where `entry.fetchedAt = Date.now()`), add:

```ts
    // Refresh SQLite timestamp
    if (userId) {
      writeSqliteCache(url, entry, userId);
    }
```

Note: The `userId` parameter is optional for backward compatibility — existing callers that don't pass it continue working with in-memory only.

- [ ] **Step 3: Verify build**

```bash
npm run build
```

- [ ] **Step 4: Test cached routes still work**

```bash
npm run dev
```

Navigate to issues/PRs tabs. Data should load. Check server console for any Prisma errors.

- [ ] **Step 5: Commit**

```bash
git add src/lib/github-cache.ts
git commit -m "feat: add SQLite persistent cache layer with read-through and write-through"
```

---

## Chunk 3: Client-Side State Management

### Task 8: Add TanStack Query Provider

**Files:**
- Create: `src/components/providers/query-provider.tsx`
- Modify: `src/app/layout.tsx`

- [ ] **Step 1: Create the provider component**

```ts
// src/components/providers/query-provider.tsx
"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";

export function QueryProvider({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 5 * 60 * 1000, // 5 minutes default
            refetchOnWindowFocus: false,
          },
        },
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      {children}
    </QueryClientProvider>
  );
}
```

- [ ] **Step 2: Wrap the root layout with QueryProvider**

In `src/app/layout.tsx`, add the import and wrap:

```ts
import { QueryProvider } from "@/components/providers/query-provider";
```

Update the body content:

```tsx
<AuthSessionProvider>
  <QueryProvider>{children}</QueryProvider>
</AuthSessionProvider>
```

- [ ] **Step 3: Verify build**

```bash
npm run build
```

- [ ] **Step 4: Commit**

```bash
git add src/components/providers/query-provider.tsx src/app/layout.tsx
git commit -m "feat: add TanStack Query provider to root layout"
```

---

### Task 9: Create Zustand Stores

**Files:**
- Create: `src/stores/viewer-store.ts`
- Create: `src/stores/dashboard-store.ts`

- [ ] **Step 1: Create viewer store**

```ts
// src/stores/viewer-store.ts
import { create } from "zustand";
import { persist } from "zustand/middleware";

interface ViewerState {
  sidebarWidth: number;
  setSidebarWidth: (width: number) => void;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  showBlame: boolean;
  setShowBlame: (show: boolean) => void;
}

export const useViewerStore = create<ViewerState>()(
  persist(
    (set) => ({
      sidebarWidth: 250,
      setSidebarWidth: (width) => set({ sidebarWidth: width }),
      activeTab: "code",
      setActiveTab: (tab) => set({ activeTab: tab }),
      showBlame: false,
      setShowBlame: (show) => set({ showBlame: show }),
    }),
    {
      name: "repovault-viewer",
    }
  )
);
```

- [ ] **Step 2: Create dashboard store**

```ts
// src/stores/dashboard-store.ts
import { create } from "zustand";
import { persist } from "zustand/middleware";

interface RecentItem {
  type: "repo" | "page";
  label: string;
  href: string;
  visitedAt: number;
}

interface DashboardState {
  recentItems: RecentItem[];
  addRecentItem: (item: Omit<RecentItem, "visitedAt">) => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;
}

const MAX_RECENT = 20;

export const useDashboardStore = create<DashboardState>()(
  persist(
    (set) => ({
      recentItems: [],
      addRecentItem: (item) =>
        set((state) => {
          const filtered = state.recentItems.filter(
            (r) => r.href !== item.href
          );
          return {
            recentItems: [
              { ...item, visitedAt: Date.now() },
              ...filtered,
            ].slice(0, MAX_RECENT),
          };
        }),
      sidebarCollapsed: false,
      setSidebarCollapsed: (collapsed) =>
        set({ sidebarCollapsed: collapsed }),
    }),
    {
      name: "repovault-dashboard",
    }
  )
);
```

- [ ] **Step 3: Verify build**

```bash
npm run build
```

- [ ] **Step 4: Commit**

```bash
git add src/stores/
git commit -m "feat: add Zustand stores for viewer and dashboard UI state"
```

---

## Chunk 4: Route Restructuring and Auth

### Task 10: Create Viewer Route Group Shell

**Files:**
- Create: `src/app/(viewer)/layout.tsx`
- Create: `src/app/(viewer)/[owner]/[repo]/layout.tsx`
- Create: `src/app/(viewer)/[owner]/[repo]/page.tsx`

- [ ] **Step 1: Create viewer top-level layout (no sidebar)**

```tsx
// src/app/(viewer)/layout.tsx
export default function ViewerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-[#0a0a14] text-[#e0e0ff]">
      {children}
    </div>
  );
}
```

- [ ] **Step 2: Create repo layout with header shell**

```tsx
// src/app/(viewer)/[owner]/[repo]/layout.tsx
import Link from "next/link";

interface RepoLayoutProps {
  children: React.ReactNode;
  params: Promise<{ owner: string; repo: string }>;
}

export default async function RepoLayout({ children, params }: RepoLayoutProps) {
  const { owner, repo } = await params;

  return (
    <div className="flex flex-col min-h-screen">
      {/* Repo Header */}
      <header className="border-b border-[#2a2a3a] bg-[#12121f] px-6 py-3">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="text-[#8888aa] hover:text-[#00f0ff] transition-colors text-sm"
          >
            Dashboard
          </Link>
          <span className="text-[#8888aa]">/</span>
          <h1 className="text-lg font-semibold">
            <span className="text-[#8888aa]">{owner}</span>
            <span className="text-[#8888aa] mx-1">/</span>
            <span className="text-[#e0e0ff]">{repo}</span>
          </h1>
        </div>

        {/* Tab Navigation */}
        <nav className="flex gap-1 mt-3 -mb-[1px]">
          {[
            { label: "Code", href: `/${owner}/${repo}` },
            { label: "Issues", href: `/${owner}/${repo}`, disabled: true },
            { label: "Pull Requests", href: `/${owner}/${repo}`, disabled: true },
            { label: "Actions", href: `/${owner}/${repo}`, disabled: true },
          ].map((tab) => (
            <span
              key={tab.label}
              className={`px-4 py-2 text-sm rounded-t border border-b-0 ${
                tab.disabled
                  ? "text-[#555570] border-transparent cursor-not-allowed"
                  : "text-[#e0e0ff] border-[#2a2a3a] bg-[#0a0a14]"
              }`}
            >
              {tab.label}
            </span>
          ))}
        </nav>
      </header>

      {/* Page Content */}
      <main className="flex-1">{children}</main>
    </div>
  );
}
```

- [ ] **Step 3: Create repo overview placeholder page**

```tsx
// src/app/(viewer)/[owner]/[repo]/page.tsx
interface RepoPageProps {
  params: Promise<{ owner: string; repo: string }>;
}

export default async function RepoOverview({ params }: RepoPageProps) {
  const { owner, repo } = await params;

  return (
    <div className="p-6">
      <div className="max-w-4xl mx-auto">
        <div className="border border-[#2a2a3a] rounded-lg bg-[#12121f] p-8 text-center">
          <h2 className="text-xl text-[#8888aa] mb-2">
            {owner}/{repo}
          </h2>
          <p className="text-[#555570]">
            Code browser coming in Sub-project 1.
          </p>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Test the viewer route**

```bash
npm run dev
```

Navigate to `http://localhost:6809/facebook/react` (or any owner/repo path). You should see the viewer layout with the repo header and placeholder content.

- [ ] **Step 5: Verify build**

```bash
npm run build
```

- [ ] **Step 6: Commit**

```bash
git add src/app/\(viewer\)/
git commit -m "feat: add (viewer) route group with repo layout shell"
```

---

### Task 11: Expand Auth Scopes

**Files:**
- Modify: `src/lib/auth.ts`

- [ ] **Step 1: Update OAuth scope string**

In `src/lib/auth.ts`, change the scope line:

```ts
          scope: "read:user repo",
```

to:

```ts
          scope: "read:user repo read:discussion read:org workflow",
```

- [ ] **Step 2: Verify build**

```bash
npm run build
```

- [ ] **Step 3: Commit**

```bash
git add src/lib/auth.ts
git commit -m "feat: expand OAuth scopes for discussions, orgs, and workflows"
```

Note: Users will be prompted to re-authorize on next login to grant the new scopes.

---

### Task 12: Fix Middleware Route Matcher

**Files:**
- Modify: `src/middleware.ts`

- [ ] **Step 1: Replace the middleware with correct route protection**

Replace the entire content of `src/middleware.ts`:

```ts
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Check for NextAuth session token cookie
  const sessionToken =
    request.cookies.get("__Secure-authjs.session-token") ??
    request.cookies.get("authjs.session-token");

  if (!sessionToken) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Match all routes except:
     * - /login (auth page)
     * - /api (API routes handle their own auth)
     * - /_next (Next.js internals)
     * - /favicon.ico, /robots.txt (static assets)
     */
    "/((?!login|api|_next|favicon\\.ico|robots\\.txt).*)",
  ],
};
```

- [ ] **Step 2: Test that login redirect works**

```bash
npm run dev
```

Open an incognito window, navigate to `http://localhost:6809/`. Should redirect to `/login`.

Open the app logged in, navigate to any page. Should load normally.

Navigate to `http://localhost:6809/facebook/react` (viewer route). Should work when logged in, redirect when not.

- [ ] **Step 3: Verify build**

```bash
npm run build
```

- [ ] **Step 4: Commit**

```bash
git add src/middleware.ts
git commit -m "fix: update middleware to protect all routes except login, api, and static assets"
```

---

## Verification Checklist

After all tasks are complete:

- [ ] `npm run build` passes with no errors
- [ ] Existing dashboard loads and all features work (repos, collections, projects, trending, scout)
- [ ] `/api/github/repo?fullName=facebook/react` returns repo data (migrated route)
- [ ] Issues/PRs/Commits tabs in GitHubViewerPane still load (cached routes still work)
- [ ] Viewer route at `/{owner}/{repo}` shows the layout shell
- [ ] Unauthenticated access to any page redirects to `/login`
- [ ] `/api/*` routes are not blocked by middleware
- [ ] TanStack Query DevTools visible in development (optional — add ReactQueryDevtools if desired)
