# Phase 4A: User Profiles + Org Pages — Implementation Plan

> **For agentic workers:** REQUIRED: Use lril-superpowers:subagent-driven-development (if subagents available) or lril-superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Read-only user and organization profile pages with contribution graphs, pinned repos, activity feeds, and follower/following lists.

**Architecture:** New `(viewer)/[owner]/page.tsx` route auto-detects user vs org via API. Profile data fetched via REST + GraphQL (first GraphQL usage in codebase). Org pages use literal `/orgs/[org]/` routes which Next.js prefers over the `[owner]` dynamic segment.

**Tech Stack:** Next.js App Router, React Query, Octokit REST + GraphQL, Lucide icons, cyberpunk theme

**Spec:** `docs/superpowers/specs/2026-03-21-phase4-complete-coverage-design.md`

---

## File Structure

### API Routes (6 files)
- `src/app/api/github/users/[username]/route.ts` — GET user/org profile (REST + GraphQL for contributions)
- `src/app/api/github/users/[username]/repos/route.ts` — GET user repos + pinned (GraphQL)
- `src/app/api/github/users/[username]/events/route.ts` — GET activity feed
- `src/app/api/github/users/[username]/followers/route.ts` — GET follower list
- `src/app/api/github/users/[username]/following/route.ts` — GET/PUT/DELETE following
- `src/app/api/github/users/[username]/starred/route.ts` — GET starred repos

### Hooks (2 files)
- `src/hooks/use-user.ts` — useUserProfile, useUserRepos, useUserEvents, useFollowers, useFollowing, useFollowUser, useUnfollowUser, useStarredRepos
- `src/hooks/use-orgs.ts` — useOrgProfile, useOrgMembers, useOrgTeams, useTeamDetail

### Components (10 files)
- `src/components/user/profile-sidebar.tsx` — Avatar, bio, meta, follow button
- `src/components/user/contribution-graph.tsx` — Heatmap grid
- `src/components/user/pinned-repos.tsx` — 2-column pinned repo cards
- `src/components/user/activity-feed.tsx` — Event timeline
- `src/components/user/follower-list.tsx` — Paginated user cards
- `src/components/user/user-repo-list.tsx` — Sortable repo list
- `src/components/org/org-sidebar.tsx` — Org logo, meta
- `src/components/org/member-list.tsx` — Member list with roles
- `src/components/org/team-list.tsx` — Team cards
- `src/components/org/team-detail.tsx` — Team members + repos

### Pages (7 files)
- `src/app/(viewer)/[owner]/page.tsx` — User/org profile (auto-detect)
- `src/app/(viewer)/[owner]/layout.tsx` — Profile layout (no repo tabs)
- `src/app/(viewer)/[owner]/followers/page.tsx` — Followers page
- `src/app/(viewer)/[owner]/following/page.tsx` — Following page
- `src/app/(viewer)/[owner]/stars/page.tsx` — Starred repos page
- `src/app/(viewer)/orgs/[org]/members/page.tsx` — Org members
- `src/app/(viewer)/orgs/[org]/teams/page.tsx` — Org teams
- `src/app/(viewer)/orgs/[org]/teams/[slug]/page.tsx` — Team detail

### Navigation (1 modification)
- `src/components/layout/sidebar.tsx` — Add "Profile" nav entry

---

## Chunk 1: API Routes + Hooks

### Task 1: User Profile API Route

**Files:**
- Create: `src/app/api/github/users/[username]/route.ts`

- [ ] **Step 1: Create user profile API route**

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit, { params }) => {
  const { username } = await params;
  if (!username) {
    return NextResponse.json({ error: "username required" }, { status: 400 });
  }

  // Fetch user profile via REST
  const { data: user } = await octokit.rest.users.getByUsername({ username });

  // Fetch contribution data via GraphQL (first usage in codebase)
  let contributions = null;
  try {
    const graphqlResponse = await octokit.graphql<{
      user: {
        contributionsCollection: {
          contributionCalendar: {
            totalContributions: number;
            weeks: Array<{
              contributionDays: Array<{
                contributionCount: number;
                date: string;
                color: string;
              }>;
            }>;
          };
        };
      };
    }>(`
      query($username: String!) {
        user(login: $username) {
          contributionsCollection {
            contributionCalendar {
              totalContributions
              weeks {
                contributionDays {
                  contributionCount
                  date
                  color
                }
              }
            }
          }
        }
      }
    `, { username });
    contributions = graphqlResponse.user.contributionsCollection.contributionCalendar;
  } catch {
    // GraphQL may fail for some users — return null
  }

  return NextResponse.json({
    ...user,
    contributions,
  });
});
```

- [ ] **Step 2: Verify route compiles**

Run: `npx tsc --noEmit`
Expected: No errors related to the new file

- [ ] **Step 3: Commit**

```bash
git add src/app/api/github/users/[username]/route.ts
git commit -m "feat(api): add user profile route with GraphQL contributions"
```

### Task 2: User Repos API Route (with pinned repos)

**Files:**
- Create: `src/app/api/github/users/[username]/repos/route.ts`

- [ ] **Step 1: Create user repos route**

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit, { params }) => {
  const { username } = await params;
  if (!username) {
    return NextResponse.json({ error: "username required" }, { status: 400 });
  }

  const page = Number(req.nextUrl.searchParams.get("page") || "1");
  const per_page = Number(req.nextUrl.searchParams.get("per_page") || "30");
  const sort = (req.nextUrl.searchParams.get("sort") as "updated" | "created" | "pushed" | "full_name") || "updated";

  // Fetch repos via REST
  const { data: repos } = await octokit.rest.repos.listForUser({
    username,
    page,
    per_page,
    sort,
  });

  // Fetch pinned repos via GraphQL
  let pinned: Array<{ name: string; owner: string }> = [];
  try {
    const graphqlResponse = await octokit.graphql<{
      user: {
        pinnedItems: {
          nodes: Array<{
            name: string;
            owner: { login: string };
          }>;
        };
      };
    }>(`
      query($username: String!) {
        user(login: $username) {
          pinnedItems(first: 6, types: [REPOSITORY]) {
            nodes {
              ... on Repository {
                name
                owner { login }
              }
            }
          }
        }
      }
    `, { username });
    pinned = graphqlResponse.user.pinnedItems.nodes.map(n => ({
      name: n.name,
      owner: n.owner.login,
    }));
  } catch {
    // Pinned repos may not be available
  }

  return NextResponse.json({
    repos,
    pinned,
    hasMore: repos.length >= per_page,
  });
});
```

- [ ] **Step 2: Commit**

```bash
git add src/app/api/github/users/[username]/repos/route.ts
git commit -m "feat(api): add user repos route with pinned repos via GraphQL"
```

### Task 3: Events, Followers, Following, Starred API Routes

**Files:**
- Create: `src/app/api/github/users/[username]/events/route.ts`
- Create: `src/app/api/github/users/[username]/followers/route.ts`
- Create: `src/app/api/github/users/[username]/following/route.ts`
- Create: `src/app/api/github/users/[username]/starred/route.ts`

- [ ] **Step 1: Create events route**

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit, { params }) => {
  const { username } = await params;
  if (!username) {
    return NextResponse.json({ error: "username required" }, { status: 400 });
  }

  const page = Number(req.nextUrl.searchParams.get("page") || "1");
  const per_page = Number(req.nextUrl.searchParams.get("per_page") || "30");

  const { data } = await octokit.rest.activity.listPublicEventsForUser({
    username,
    page,
    per_page,
  });

  return NextResponse.json({
    events: data,
    hasMore: data.length >= per_page,
  });
});
```

- [ ] **Step 2: Create followers route**

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit, { params }) => {
  const { username } = await params;
  if (!username) {
    return NextResponse.json({ error: "username required" }, { status: 400 });
  }

  const page = Number(req.nextUrl.searchParams.get("page") || "1");
  const per_page = Number(req.nextUrl.searchParams.get("per_page") || "30");

  const { data } = await octokit.rest.users.listFollowersForUser({
    username,
    page,
    per_page,
  });

  return NextResponse.json({
    users: data,
    hasMore: data.length >= per_page,
  });
});
```

- [ ] **Step 3: Create following route with follow/unfollow**

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit, { params }) => {
  const { username } = await params;
  if (!username) {
    return NextResponse.json({ error: "username required" }, { status: 400 });
  }

  const page = Number(req.nextUrl.searchParams.get("page") || "1");
  const per_page = Number(req.nextUrl.searchParams.get("per_page") || "30");

  const { data } = await octokit.rest.users.listFollowingForUser({
    username,
    page,
    per_page,
  });

  return NextResponse.json({
    users: data,
    hasMore: data.length >= per_page,
  });
});

export const PUT = withGitHubSession(async (req, octokit, { params }) => {
  const { username } = await params;
  if (!username) {
    return NextResponse.json({ error: "username required" }, { status: 400 });
  }

  await octokit.rest.users.follow({ username });
  return NextResponse.json({ success: true });
});

export const DELETE = withGitHubSession(async (req, octokit, { params }) => {
  const { username } = await params;
  if (!username) {
    return NextResponse.json({ error: "username required" }, { status: 400 });
  }

  await octokit.rest.users.unfollow({ username });
  return NextResponse.json({ success: true });
});
```

- [ ] **Step 4: Create starred repos route**

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit, { params }) => {
  const { username } = await params;
  if (!username) {
    return NextResponse.json({ error: "username required" }, { status: 400 });
  }

  const page = Number(req.nextUrl.searchParams.get("page") || "1");
  const per_page = Number(req.nextUrl.searchParams.get("per_page") || "30");
  const sort = (req.nextUrl.searchParams.get("sort") as "created" | "updated") || "created";

  const { data } = await octokit.rest.activity.listReposStarredByUser({
    username,
    page,
    per_page,
    sort,
  });

  return NextResponse.json({
    repos: data,
    hasMore: data.length >= per_page,
  });
});
```

- [ ] **Step 5: Verify all routes compile**

Run: `npx tsc --noEmit`
Expected: No errors

- [ ] **Step 6: Commit**

```bash
git add src/app/api/github/users/[username]/events/route.ts \
        src/app/api/github/users/[username]/followers/route.ts \
        src/app/api/github/users/[username]/following/route.ts \
        src/app/api/github/users/[username]/starred/route.ts
git commit -m "feat(api): add events, followers, following, starred routes"
```

### Task 4: Org API Routes

**Files:**
- Create: `src/app/api/github/orgs/[org]/route.ts`
- Create: `src/app/api/github/orgs/[org]/members/route.ts`
- Create: `src/app/api/github/orgs/[org]/teams/route.ts`
- Create: `src/app/api/github/orgs/[org]/teams/[slug]/route.ts`

- [ ] **Step 1: Create org profile route**

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit, { params }) => {
  const { org } = await params;
  if (!org) {
    return NextResponse.json({ error: "org required" }, { status: 400 });
  }

  const { data } = await octokit.rest.orgs.get({ org });
  return NextResponse.json(data);
});
```

- [ ] **Step 2: Create org members route**

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit, { params }) => {
  const { org } = await params;
  if (!org) {
    return NextResponse.json({ error: "org required" }, { status: 400 });
  }

  const page = Number(req.nextUrl.searchParams.get("page") || "1");
  const per_page = Number(req.nextUrl.searchParams.get("per_page") || "30");
  const role = (req.nextUrl.searchParams.get("role") as "all" | "admin" | "member") || "all";

  const { data } = await octokit.rest.orgs.listMembers({
    org,
    page,
    per_page,
    role,
  });

  return NextResponse.json({
    members: data,
    hasMore: data.length >= per_page,
  });
});
```

- [ ] **Step 3: Create org teams route**

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit, { params }) => {
  const { org } = await params;
  if (!org) {
    return NextResponse.json({ error: "org required" }, { status: 400 });
  }

  const page = Number(req.nextUrl.searchParams.get("page") || "1");
  const per_page = Number(req.nextUrl.searchParams.get("per_page") || "30");

  const { data } = await octokit.rest.teams.list({
    org,
    page,
    per_page,
  });

  return NextResponse.json({
    teams: data,
    hasMore: data.length >= per_page,
  });
});
```

- [ ] **Step 4: Create team detail route**

```typescript
import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit, { params }) => {
  const { org, slug } = await params;
  if (!org || !slug) {
    return NextResponse.json({ error: "org and slug required" }, { status: 400 });
  }

  const [team, members, repos] = await Promise.all([
    octokit.rest.teams.getByName({ org, team_slug: slug }).then(r => r.data),
    octokit.rest.teams.listMembersInOrg({ org, team_slug: slug, per_page: 100 }).then(r => r.data),
    octokit.rest.teams.listReposInOrg({ org, team_slug: slug, per_page: 100 }).then(r => r.data),
  ]);

  return NextResponse.json({ team, members, repos });
});
```

- [ ] **Step 5: Verify and commit**

Run: `npx tsc --noEmit`

```bash
git add src/app/api/github/orgs/
git commit -m "feat(api): add org profile, members, teams, team detail routes"
```

### Task 5: React Query Hooks — use-user.ts

**Files:**
- Create: `src/hooks/use-user.ts`

- [ ] **Step 1: Create user hooks**

```typescript
"use client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

export function useUserProfile(username: string) {
  return useQuery({
    queryKey: ["user", username],
    queryFn: async () => {
      const res = await fetch(`/api/github/users/${username}`);
      if (!res.ok) throw new Error("Failed to fetch user profile");
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
    enabled: !!username,
  });
}

export function useUserRepos(username: string, page = 1, sort = "updated") {
  return useQuery({
    queryKey: ["user-repos", username, page, sort],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), per_page: "30", sort });
      const res = await fetch(`/api/github/users/${username}/repos?${params}`);
      if (!res.ok) throw new Error("Failed to fetch user repos");
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
    enabled: !!username,
  });
}

export function useUserEvents(username: string, page = 1) {
  return useQuery({
    queryKey: ["user-events", username, page],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), per_page: "20" });
      const res = await fetch(`/api/github/users/${username}/events?${params}`);
      if (!res.ok) throw new Error("Failed to fetch user events");
      return res.json();
    },
    staleTime: 2 * 60 * 1000,
    enabled: !!username,
  });
}

export function useFollowers(username: string, page = 1) {
  return useQuery({
    queryKey: ["followers", username, page],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page) });
      const res = await fetch(`/api/github/users/${username}/followers?${params}`);
      if (!res.ok) throw new Error("Failed to fetch followers");
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
    enabled: !!username,
  });
}

export function useFollowing(username: string, page = 1) {
  return useQuery({
    queryKey: ["following", username, page],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page) });
      const res = await fetch(`/api/github/users/${username}/following?${params}`);
      if (!res.ok) throw new Error("Failed to fetch following");
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
    enabled: !!username,
  });
}

export function useFollowUser(username: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/github/users/${username}/following`, { method: "PUT" });
      if (!res.ok) throw new Error("Failed to follow user");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["user", username] });
      queryClient.invalidateQueries({ queryKey: ["followers", username] });
    },
  });
}

export function useUnfollowUser(username: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/github/users/${username}/following`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to unfollow user");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["user", username] });
      queryClient.invalidateQueries({ queryKey: ["followers", username] });
    },
  });
}

export function useStarredRepos(username: string, page = 1, sort = "created") {
  return useQuery({
    queryKey: ["starred", username, page, sort],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), sort });
      const res = await fetch(`/api/github/users/${username}/starred?${params}`);
      if (!res.ok) throw new Error("Failed to fetch starred repos");
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
    enabled: !!username,
  });
}
```

- [ ] **Step 2: Commit**

```bash
git add src/hooks/use-user.ts
git commit -m "feat(hooks): add user profile React Query hooks"
```

### Task 6: React Query Hooks — use-orgs.ts

**Files:**
- Create: `src/hooks/use-orgs.ts`

- [ ] **Step 1: Create org hooks**

```typescript
"use client";
import { useQuery } from "@tanstack/react-query";

export function useOrgProfile(org: string) {
  return useQuery({
    queryKey: ["org", org],
    queryFn: async () => {
      const res = await fetch(`/api/github/orgs/${org}`);
      if (!res.ok) throw new Error("Failed to fetch org profile");
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
    enabled: !!org,
  });
}

export function useOrgMembers(org: string, page = 1) {
  return useQuery({
    queryKey: ["org-members", org, page],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page) });
      const res = await fetch(`/api/github/orgs/${org}/members?${params}`);
      if (!res.ok) throw new Error("Failed to fetch org members");
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
    enabled: !!org,
  });
}

export function useOrgTeams(org: string, page = 1) {
  return useQuery({
    queryKey: ["org-teams", org, page],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page) });
      const res = await fetch(`/api/github/orgs/${org}/teams?${params}`);
      if (!res.ok) throw new Error("Failed to fetch org teams");
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
    enabled: !!org,
  });
}

export function useTeamDetail(org: string, slug: string) {
  return useQuery({
    queryKey: ["team", org, slug],
    queryFn: async () => {
      const res = await fetch(`/api/github/orgs/${org}/teams/${slug}`);
      if (!res.ok) throw new Error("Failed to fetch team detail");
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
    enabled: !!org && !!slug,
  });
}
```

- [ ] **Step 2: Commit**

```bash
git add src/hooks/use-orgs.ts
git commit -m "feat(hooks): add org profile React Query hooks"
```

---

## Chunk 2: User Profile Components + Pages

### Task 7: ProfileSidebar Component

**Files:**
- Create: `src/components/user/profile-sidebar.tsx`

- [ ] **Step 1: Create ProfileSidebar**

Build the left sidebar shown in the mockup: avatar (rounded, cyan border), display name, username, bio, follow button, meta info (company, location, website, twitter), follower/following counts as links.

Props: `user` (profile data from API), `onFollow`/`onUnfollow` callbacks, `isFollowing` boolean.

Follow the cyberpunk theme colors: `#0a0a14` background, `#e0e0ff` text, `#8888aa` secondary, `#00f0ff` accent, `#2a2a3a` borders.

- [ ] **Step 2: Commit**

```bash
git add src/components/user/profile-sidebar.tsx
git commit -m "feat(ui): add user ProfileSidebar component"
```

### Task 8: ContributionGraph Component

**Files:**
- Create: `src/components/user/contribution-graph.tsx`

- [ ] **Step 1: Create ContributionGraph**

Render a GitHub-style contribution heatmap from the `contributions` data (array of weeks with days). Use CSS grid with 7 rows (days) and auto-flowing columns (weeks). Each cell is 10x10px with 2px gap and border-radius.

Map contribution counts to opacity levels of `rgba(0, 240, 255, opacity)` (cyberpunk cyan):
- 0 contributions: `0.05`
- 1-3: `0.2`
- 4-6: `0.4`
- 7-9: `0.6`
- 10+: `0.8`

Show total contributions count below. Handle null/missing data with empty state message.

- [ ] **Step 2: Commit**

```bash
git add src/components/user/contribution-graph.tsx
git commit -m "feat(ui): add ContributionGraph heatmap component"
```

### Task 9: PinnedRepos + ActivityFeed Components

**Files:**
- Create: `src/components/user/pinned-repos.tsx`
- Create: `src/components/user/activity-feed.tsx`

- [ ] **Step 1: Create PinnedRepos**

2-column grid of pinned repository cards. Each card shows: repo name (cyan link), description, language dot + name, star count, fork count. Border `#2a2a3a`, hover state.

Props: `repos` array (from the pinned data), `owner` string for linking.

- [ ] **Step 2: Create ActivityFeed**

Timeline of events from the events API. Left border line with event entries. Each entry shows: relative time, event description with repo link. Handle event types: PushEvent, PullRequestEvent, IssuesEvent, WatchEvent, CreateEvent, ForkEvent.

Props: `events` array, `hasMore` boolean, `onLoadMore` callback.

- [ ] **Step 3: Commit**

```bash
git add src/components/user/pinned-repos.tsx src/components/user/activity-feed.tsx
git commit -m "feat(ui): add PinnedRepos and ActivityFeed components"
```

### Task 10: FollowerList + UserRepoList Components

**Files:**
- Create: `src/components/user/follower-list.tsx`
- Create: `src/components/user/user-repo-list.tsx`

- [ ] **Step 1: Create FollowerList**

Paginated grid of user cards. Each card: avatar, display name, username, bio (truncated), follow/unfollow button. Reused for both followers and following pages.

Props: `users` array, `hasMore`, `onLoadMore`, `onFollow`, `onUnfollow`, `followingSet` (Set of usernames the current user follows).

- [ ] **Step 2: Create UserRepoList**

List of repos with sort controls (updated, created, name, stars). Each row: repo name (link), description, language, stars, forks, visibility badge, last updated.

Props: `repos` array, `sort`, `onSortChange`, `hasMore`, `onLoadMore`.

- [ ] **Step 3: Commit**

```bash
git add src/components/user/follower-list.tsx src/components/user/user-repo-list.tsx
git commit -m "feat(ui): add FollowerList and UserRepoList components"
```

### Task 11: User Profile Page + Layout

**Files:**
- Create: `src/app/(viewer)/[owner]/layout.tsx` — Profile layout (overrides repo layout for non-repo routes)
- Create: `src/app/(viewer)/[owner]/page.tsx` — Profile page

- [ ] **Step 1: Create profile layout**

The `[owner]` layout must check whether the path includes a `[repo]` segment. Since Next.js nests `[owner]/[repo]/layout.tsx` separately, this layout only applies to the owner-level pages (profile, followers, following, stars).

Layout structure: minimal header with back arrow and owner name. No repo tabs.

Note: The existing `[owner]/[repo]/layout.tsx` handles repo pages — this new `[owner]/layout.tsx` handles owner-only pages and must NOT conflict. Since Next.js applies the closest layout, this works naturally.

**Important:** The existing `[owner]/[repo]/layout.tsx` already exists. The new `[owner]/layout.tsx` wraps both owner-only and owner/repo pages. Keep it minimal — just provide the page container, since the repo layout adds its own chrome.

- [ ] **Step 2: Create profile page**

The page fetches the user/org profile and auto-detects type:
- If `user.type === "Organization"` → render org profile
- Otherwise → render user profile

User profile: 2-column layout with `ProfileSidebar` on left and tabbed content on right. Tabs: Overview (pinned repos + contribution graph + activity), Repositories, Stars, Followers, Following. Default tab is Overview.

For the initial implementation, render inline. The separate pages at `/[owner]/followers` etc. will provide full-page views.

- [ ] **Step 3: Commit**

```bash
git add src/app/(viewer)/[owner]/layout.tsx src/app/(viewer)/[owner]/page.tsx
git commit -m "feat(pages): add user/org profile page with auto-detection"
```

### Task 12: Followers, Following, Stars Pages

**Files:**
- Create: `src/app/(viewer)/[owner]/followers/page.tsx`
- Create: `src/app/(viewer)/[owner]/following/page.tsx`
- Create: `src/app/(viewer)/[owner]/stars/page.tsx`

- [ ] **Step 1: Create followers page**

Simple page that uses `useFollowers` hook and renders `FollowerList`. Include back link to profile. Paginated.

- [ ] **Step 2: Create following page**

Same pattern as followers, using `useFollowing` hook.

- [ ] **Step 3: Create stars page**

Uses `useStarredRepos` hook and renders `UserRepoList` with sort controls.

- [ ] **Step 4: Commit**

```bash
git add src/app/(viewer)/[owner]/followers/page.tsx \
        src/app/(viewer)/[owner]/following/page.tsx \
        src/app/(viewer)/[owner]/stars/page.tsx
git commit -m "feat(pages): add followers, following, and stars pages"
```

---

## Chunk 3: Org Components + Pages + Navigation

### Task 13: Org Components

**Files:**
- Create: `src/components/org/org-sidebar.tsx`
- Create: `src/components/org/member-list.tsx`
- Create: `src/components/org/team-list.tsx`
- Create: `src/components/org/team-detail.tsx`

- [ ] **Step 1: Create OrgSidebar**

Similar to ProfileSidebar but for orgs: org logo (square, rounded corners), org name, description, meta info (location, website, email), member count, team count.

- [ ] **Step 2: Create MemberList**

Paginated list of org members. Each row: avatar, username (link to profile), role badge (admin/member).

- [ ] **Step 3: Create TeamList**

List of teams. Each card: team name, description, member count, privacy badge (secret/visible). Click navigates to team detail.

- [ ] **Step 4: Create TeamDetail**

Two sections: Members (avatar grid with names) and Repositories (repo cards with descriptions). Uses `useTeamDetail` hook.

- [ ] **Step 5: Commit**

```bash
git add src/components/org/
git commit -m "feat(ui): add org sidebar, member list, team list, team detail components"
```

### Task 14: Org Pages

**Files:**
- Create: `src/app/(viewer)/orgs/[org]/members/page.tsx`
- Create: `src/app/(viewer)/orgs/[org]/teams/page.tsx`
- Create: `src/app/(viewer)/orgs/[org]/teams/[slug]/page.tsx`

- [ ] **Step 1: Create org members page**

Uses `useOrgMembers` hook, renders `MemberList`. Header with org name and back link.

- [ ] **Step 2: Create org teams page**

Uses `useOrgTeams` hook, renders `TeamList`. Header with org name.

- [ ] **Step 3: Create team detail page**

Uses `useTeamDetail` hook, renders `TeamDetail`. Header with org name > team name breadcrumb.

- [ ] **Step 4: Commit**

```bash
git add src/app/(viewer)/orgs/
git commit -m "feat(pages): add org members, teams, team detail pages"
```

### Task 15: Add Profile to Sidebar Navigation

**Files:**
- Modify: `src/components/layout/sidebar.tsx`

- [ ] **Step 1: Add Profile and Gists nav entries**

Add to `navItemsAfter` array (before Settings):
- `{ href: "/profile", label: "Profile", icon: User }` — links to the current user's profile
- `{ href: "/gists", label: "Gists", icon: FileCode }` — placeholder for Phase 4B

Import `User` and `FileCode` from lucide-react.

Note: The Profile link should navigate to `/${session.user.name}` (the authenticated user's GitHub username). Since the nav items are static, add a dynamic profile link in the user session section at the bottom instead, or make the profile link resolve dynamically.

Better approach: Add a "Your Profile" link to the user section at the bottom of the sidebar (near the logout button), and add "Gists" as a static nav item.

- [ ] **Step 2: Verify and commit**

Run: `npx tsc --noEmit`

```bash
git add src/components/layout/sidebar.tsx
git commit -m "feat(nav): add Gists and Profile links to sidebar"
```

### Task 16: Final verification

- [ ] **Step 1: Run TypeScript check**

Run: `npx tsc --noEmit`
Expected: No errors

- [ ] **Step 2: Run dev server and smoke test**

Run: `npm run dev`
- Navigate to `/{your-github-username}` — should show profile
- Navigate to `/{org-name}` (e.g., `vercel`) — should show org profile
- Click followers/following links — should show lists
- Check sidebar has new entries

- [ ] **Step 3: Commit any fixes**

```bash
git add -A
git commit -m "fix: Phase 4A polish and fixes"
```
