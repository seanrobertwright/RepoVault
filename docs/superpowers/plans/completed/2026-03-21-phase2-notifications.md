# Phase 2: Notifications — Implementation Plan

> **For agentic workers:** REQUIRED: Use lril-superpowers:subagent-driven-development (if subagents available) or lril-superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a notification center with heuristic prioritization, header bell with polling, dropdown preview, full management page, and context banners on destination pages — so the user never needs to check GitHub for what needs attention.

**Architecture:** Extends the existing Next.js App Router API layer with 4 new notification routes using `withGitHubSession` + Octokit. Two pure utility modules handle priority classification and URL resolution. A React Query hook layer connects the API to a bell component (60s polling), dropdown panel (latest 15 grouped by repo), and full `/notifications` page (filters, bulk actions, pagination). Context banners on PR pages explain why the user arrived via notification.

**Tech Stack:** Next.js App Router, Octokit REST API, React Query, lucide-react, Tailwind CSS

---

## File Structure

### New Files
| File | Responsibility |
|------|---------------|
| `src/lib/notification-priority.ts` | Heuristic priority function + sort utility |
| `src/lib/notification-url-resolver.ts` | GitHub API URL → internal RepoVault route |
| `src/app/api/github/notifications/route.ts` | List notifications with priority + resolved URLs |
| `src/app/api/github/notifications/unread-count/route.ts` | Lightweight unread count for badge |
| `src/app/api/github/notifications/[threadId]/read/route.ts` | Mark single notification as read |
| `src/app/api/github/notifications/read-all/route.ts` | Mark all as read |
| `src/hooks/use-notifications.ts` | React Query hooks for notifications |
| `src/components/notifications/notification-item.tsx` | Shared notification row component |
| `src/components/notifications/notification-dropdown.tsx` | Dropdown panel anchored to bell |
| `src/components/notifications/notification-bell.tsx` | Header bell icon with badge + dropdown |
| `src/components/notifications/notification-context-banner.tsx` | Context banner for destination pages |
| `src/app/(dashboard)/notifications/page.tsx` | Full notifications management page |

### Modified Files
| File | Changes |
|------|---------|
| `src/components/layout/app-shell.tsx` | Add NotificationBell between SearchBar and AIStatusIndicator |
| `src/app/(viewer)/[owner]/[repo]/pulls/[number]/page.tsx` | Add NotificationContextBanner at top |

---

## Chunk 1: Utility Modules

### Task 1: Notification Priority Function

**Files:**
- Create: `src/lib/notification-priority.ts`

- [ ] **Step 1: Create the priority module**

```typescript
// src/lib/notification-priority.ts

export type NotificationPriority = "urgent" | "high" | "normal" | "low";

const PRIORITY_ORDER: Record<NotificationPriority, number> = {
  urgent: 0,
  high: 1,
  normal: 2,
  low: 3,
};

const URGENT_REASONS = new Set(["review_requested", "security_alert"]);
const HIGH_REASONS = new Set(["mention", "assign", "author"]);
const NORMAL_REASONS = new Set([
  "subscribed",
  "comment",
  "state_change",
  "team_mention",
]);

export function getNotificationPriority(reason: string): NotificationPriority {
  if (URGENT_REASONS.has(reason)) return "urgent";
  if (HIGH_REASONS.has(reason)) return "high";
  if (NORMAL_REASONS.has(reason)) return "normal";
  return "low";
}

export function sortByPriority<
  T extends { priority: NotificationPriority; updated_at: string }
>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const priorityDiff = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
    if (priorityDiff !== 0) return priorityDiff;
    return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
  });
}
```

- [ ] **Step 2: Commit**

```bash
git add src/lib/notification-priority.ts
git commit -m "feat(notifications): add heuristic priority function and sort utility"
```

---

### Task 2: URL Resolver

**Files:**
- Create: `src/lib/notification-url-resolver.ts`

- [ ] **Step 1: Create the URL resolver module**

```typescript
// src/lib/notification-url-resolver.ts

interface ResolvedUrl {
  href: string;
  isInternal: boolean;
}

/**
 * Converts a GitHub API subject URL to an internal RepoVault route.
 * Falls back to an external GitHub URL if the resource type isn't supported internally.
 */
export function resolveNotificationUrl(
  subjectUrl: string | null,
  subjectType: string,
  repoFullName: string
): ResolvedUrl {
  if (!subjectUrl) {
    return { href: `/${repoFullName}`, isInternal: true };
  }

  // GitHub API URLs look like: https://api.github.com/repos/{owner}/{repo}/pulls/{n}
  const apiPattern = /\/repos\/([^/]+)\/([^/]+)\/(pulls|issues|commits)\/(.+)$/;
  const match = subjectUrl.match(apiPattern);

  if (!match) {
    // Can't parse — link to repo
    return { href: `/${repoFullName}`, isInternal: true };
  }

  const [, owner, repo, resourceType, id] = match;

  switch (resourceType) {
    case "pulls":
      return { href: `/${owner}/${repo}/pulls/${id}`, isInternal: true };
    case "issues":
      // Issues page not built yet — link externally
      return {
        href: `https://github.com/${owner}/${repo}/issues/${id}`,
        isInternal: false,
      };
    case "commits":
      // Navigate to repo viewer
      return { href: `/${owner}/${repo}`, isInternal: true };
    default:
      return { href: `/${repoFullName}`, isInternal: true };
  }
}

/**
 * Maps notification reason to a human-readable context message.
 */
export function getReasonMessage(
  reason: string,
  subjectType: string
): string {
  const typeLabel =
    subjectType === "PullRequest"
      ? "PR"
      : subjectType === "Issue"
        ? "issue"
        : subjectType.toLowerCase();

  switch (reason) {
    case "review_requested":
      return `You were asked to review this ${typeLabel}`;
    case "mention":
      return `You were mentioned in this ${typeLabel}`;
    case "assign":
      return `You were assigned to this ${typeLabel}`;
    case "author":
      return `You authored this ${typeLabel}`;
    case "subscribed":
      return `You're subscribed to this ${typeLabel}`;
    case "comment":
      return `Someone commented on this ${typeLabel}`;
    case "state_change":
      return `This ${typeLabel} was updated`;
    case "team_mention":
      return `Your team was mentioned in this ${typeLabel}`;
    case "security_alert":
      return "Security alert detected";
    default:
      return `Activity on this ${typeLabel}`;
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add src/lib/notification-url-resolver.ts
git commit -m "feat(notifications): add URL resolver and reason message utility"
```

---

## Chunk 2: API Routes

### Task 3: List Notifications API Route

**Files:**
- Create: `src/app/api/github/notifications/route.ts`

- [ ] **Step 1: Create the route file**

```typescript
// src/app/api/github/notifications/route.ts
import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";
import {
  getNotificationPriority,
  sortByPriority,
} from "@/lib/notification-priority";
import { resolveNotificationUrl } from "@/lib/notification-url-resolver";

export const GET = withGitHubSession(async (req, octokit) => {
  const all = req.nextUrl.searchParams.get("all") === "true";
  const participating =
    req.nextUrl.searchParams.get("participating") === "true";
  const page = parseInt(req.nextUrl.searchParams.get("page") || "1", 10);
  const perPage = parseInt(
    req.nextUrl.searchParams.get("per_page") || "30",
    10
  );

  const { data, headers } = await octokit.rest.activity.listNotificationsForAuthenticatedUser({
    all,
    participating,
    page,
    per_page: perPage,
  });

  const items = data.map((n) => {
    const repoFullName = n.repository.full_name;
    const [owner, name] = repoFullName.split("/");
    const priority = getNotificationPriority(n.reason);
    const resolved = resolveNotificationUrl(
      n.subject.url,
      n.subject.type,
      repoFullName
    );

    return {
      id: n.id,
      reason: n.reason,
      subject: {
        title: n.subject.title,
        type: n.subject.type,
        url: n.subject.url,
      },
      repository: {
        full_name: repoFullName,
        owner,
        name,
      },
      unread: n.unread,
      updated_at: n.updated_at,
      priority,
      internalUrl: resolved.href,
      isInternalLink: resolved.isInternal,
    };
  });

  const sorted = sortByPriority(items);

  return NextResponse.json({
    items: sorted,
    hasMore: data.length === perPage,
    rateLimitRemaining: parseInt(
      (headers as Record<string, string>)["x-ratelimit-remaining"] || "0",
      10
    ),
  });
});
```

- [ ] **Step 2: Commit**

```bash
git add src/app/api/github/notifications/route.ts
git commit -m "feat(notifications): add list notifications API with priority and URL resolution"
```

---

### Task 4: Unread Count API Route

**Files:**
- Create: `src/app/api/github/notifications/unread-count/route.ts`

- [ ] **Step 1: Create the route file**

```typescript
// src/app/api/github/notifications/unread-count/route.ts
import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  // Fetch minimal page to count unread — GitHub doesn't have a dedicated count endpoint
  // Use per_page=1 with participating=false to get total via response length check,
  // or fetch a reasonable batch and count
  const { data } = await octokit.rest.activity.listNotificationsForAuthenticatedUser({
    all: false, // unread only
    per_page: 100, // max to get a reasonable count
  });

  return NextResponse.json({ count: data.length });
});
```

- [ ] **Step 2: Commit**

```bash
git add src/app/api/github/notifications/unread-count/route.ts
git commit -m "feat(notifications): add unread count API for bell badge"
```

---

### Task 5: Mark As Read API Route

**Files:**
- Create: `src/app/api/github/notifications/[threadId]/read/route.ts`

- [ ] **Step 1: Create the route file**

```typescript
// src/app/api/github/notifications/[threadId]/read/route.ts
import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const PATCH = withGitHubSession(async (req, octokit) => {
  const url = new URL(req.url);
  const segments = url.pathname.split("/");
  const threadIdx = segments.indexOf("notifications") + 1;
  const thread_id = parseInt(segments[threadIdx], 10);

  if (isNaN(thread_id)) {
    return NextResponse.json(
      { error: "Invalid thread ID" },
      { status: 400 }
    );
  }

  await octokit.rest.activity.markThreadAsRead({ thread_id });

  return NextResponse.json({ success: true, threadId: thread_id });
});
```

- [ ] **Step 2: Commit**

```bash
git add src/app/api/github/notifications/[threadId]/read/route.ts
git commit -m "feat(notifications): add mark-as-read API route"
```

---

### Task 6: Mark All Read API Route

**Files:**
- Create: `src/app/api/github/notifications/read-all/route.ts`

- [ ] **Step 1: Create the route file**

```typescript
// src/app/api/github/notifications/read-all/route.ts
import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const PUT = withGitHubSession(async (req, octokit) => {
  const body = await req.json().catch(() => ({}));
  const repo = body.repo as string | undefined;

  if (repo) {
    // Scope to a specific repo
    const [owner, repoName] = repo.split("/");
    await octokit.rest.activity.markRepoNotificationsAsRead({
      owner,
      repo: repoName,
    });
  } else {
    await octokit.rest.activity.markNotificationsAsRead();
  }

  return NextResponse.json({ success: true });
});
```

- [ ] **Step 2: Commit**

```bash
git add src/app/api/github/notifications/read-all/route.ts
git commit -m "feat(notifications): add mark-all-read API route"
```

---

## Chunk 3: React Query Hooks

### Task 7: Notification Hooks

**Files:**
- Create: `src/hooks/use-notifications.ts`

- [ ] **Step 1: Create the hooks file**

```typescript
// src/hooks/use-notifications.ts
"use client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

export function useUnreadCount() {
  return useQuery({
    queryKey: ["notifications-unread-count"],
    queryFn: async () => {
      const res = await fetch("/api/github/notifications/unread-count");
      if (!res.ok) throw new Error("Failed to fetch unread count");
      return res.json() as Promise<{ count: number }>;
    },
    refetchInterval: 60 * 1000, // Poll every 60s
    staleTime: 30 * 1000,
  });
}

interface NotificationFilters {
  all?: boolean;
  participating?: boolean;
  page?: number;
  perPage?: number;
}

export function useNotifications(filters: NotificationFilters = {}) {
  const { all = false, participating = false, page = 1, perPage = 30 } = filters;

  return useQuery({
    queryKey: ["notifications", all, participating, page, perPage],
    queryFn: async () => {
      const params = new URLSearchParams({
        all: String(all),
        participating: String(participating),
        page: String(page),
        per_page: String(perPage),
      });
      const res = await fetch(`/api/github/notifications?${params}`);
      if (!res.ok) throw new Error("Failed to fetch notifications");
      return res.json();
    },
    staleTime: 30 * 1000,
  });
}

export function useMarkAsRead() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (threadId: string) => {
      const res = await fetch(
        `/api/github/notifications/${threadId}/read`,
        { method: "PATCH" }
      );
      if (!res.ok) throw new Error("Failed to mark as read");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["notifications-unread-count"],
      });
      queryClient.invalidateQueries({
        queryKey: ["notifications"],
      });
    },
  });
}

export function useMarkAllRead() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (repo?: string) => {
      const res = await fetch("/api/github/notifications/read-all", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(repo ? { repo } : {}),
      });
      if (!res.ok) throw new Error("Failed to mark all as read");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["notifications-unread-count"],
      });
      queryClient.invalidateQueries({
        queryKey: ["notifications"],
      });
    },
  });
}
```

- [ ] **Step 2: Verify the file compiles**

Run: `npx tsc --noEmit`
Expected: No errors related to `use-notifications.ts`

- [ ] **Step 3: Commit**

```bash
git add src/hooks/use-notifications.ts
git commit -m "feat(notifications): add React Query hooks for notifications"
```

---

## Chunk 4: Notification Components

### Task 8: Notification Item Component

**Files:**
- Create: `src/components/notifications/notification-item.tsx`

- [ ] **Step 1: Create the component**

```typescript
// src/components/notifications/notification-item.tsx
"use client";
import Link from "next/link";
import {
  GitPullRequest,
  CircleDot,
  GitCommit,
  Tag,
  MessageSquare,
} from "lucide-react";
import type { NotificationPriority } from "@/lib/notification-priority";

interface NotificationItemProps {
  id: string;
  reason: string;
  subject: {
    title: string;
    type: string;
    url: string;
  };
  repository: {
    full_name: string;
    owner: string;
    name: string;
  };
  unread: boolean;
  updated_at: string;
  priority: NotificationPriority;
  internalUrl: string;
  isInternalLink: boolean;
  onMarkAsRead?: (id: string) => void;
  compact?: boolean;
}

const PRIORITY_COLORS: Record<NotificationPriority, string> = {
  urgent: "bg-[#ff2d95]",
  high: "bg-[#ff6e27]",
  normal: "bg-[#00f0ff]",
  low: "bg-[#8888aa]",
};

const REASON_STYLES: Record<string, { bg: string; border: string; text: string }> = {
  review_requested: {
    bg: "bg-[#ff2d95]/10",
    border: "border-[#ff2d95]/20",
    text: "text-[#ff2d95]",
  },
  mention: {
    bg: "bg-[#ff6e27]/10",
    border: "border-[#ff6e27]/20",
    text: "text-[#ff6e27]",
  },
  assign: {
    bg: "bg-[#ff6e27]/10",
    border: "border-[#ff6e27]/20",
    text: "text-[#ff6e27]",
  },
  author: {
    bg: "bg-[#b44dff]/10",
    border: "border-[#b44dff]/20",
    text: "text-[#b44dff]",
  },
  subscribed: {
    bg: "bg-[#00f0ff]/10",
    border: "border-[#00f0ff]/20",
    text: "text-[#00f0ff]",
  },
  comment: {
    bg: "bg-[#00f0ff]/10",
    border: "border-[#00f0ff]/20",
    text: "text-[#00f0ff]",
  },
  state_change: {
    bg: "bg-[#39ff14]/10",
    border: "border-[#39ff14]/20",
    text: "text-[#39ff14]",
  },
};

const DEFAULT_REASON_STYLE = {
  bg: "bg-[#8888aa]/10",
  border: "border-[#8888aa]/20",
  text: "text-[#8888aa]",
};

function SubjectIcon({ type }: { type: string }) {
  switch (type) {
    case "PullRequest":
      return <GitPullRequest className="w-3.5 h-3.5 text-[#00f0ff]" />;
    case "Issue":
      return <CircleDot className="w-3.5 h-3.5 text-[#39ff14]" />;
    case "Commit":
      return <GitCommit className="w-3.5 h-3.5 text-[#b44dff]" />;
    case "Release":
      return <Tag className="w-3.5 h-3.5 text-[#ff6e27]" />;
    default:
      return <MessageSquare className="w-3.5 h-3.5 text-[#8888aa]" />;
  }
}

function timeAgo(date: string): string {
  const seconds = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  const intervals = [
    { label: "d", seconds: 86400 },
    { label: "h", seconds: 3600 },
    { label: "m", seconds: 60 },
  ];
  for (const { label, seconds: s } of intervals) {
    const count = Math.floor(seconds / s);
    if (count >= 1) return `${count}${label} ago`;
  }
  return "just now";
}

export function NotificationItem({
  id,
  reason,
  subject,
  repository,
  unread,
  updated_at,
  priority,
  internalUrl,
  isInternalLink,
  onMarkAsRead,
  compact = false,
}: NotificationItemProps) {
  const reasonStyle = REASON_STYLES[reason] || DEFAULT_REASON_STYLE;
  const reasonLabel = reason.replace(/_/g, " ");

  const handleClick = () => {
    if (unread && onMarkAsRead) {
      onMarkAsRead(id);
    }
  };

  const content = (
    <div
      className={`flex items-start gap-2.5 px-4 py-2.5 cursor-pointer transition-colors hover:bg-[#00f0ff]/5 ${
        unread ? "" : "opacity-60"
      }`}
      onClick={handleClick}
    >
      {/* Priority dot */}
      <span
        className={`w-1.5 h-1.5 rounded-full flex-shrink-0 mt-1.5 ${PRIORITY_COLORS[priority]}`}
        title={priority}
      />

      {/* Type icon */}
      <span className="flex-shrink-0 mt-0.5">
        <SubjectIcon type={subject.type} />
      </span>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <div className="text-sm text-[#e0e0ff] truncate">{subject.title}</div>
        <div className="flex items-center gap-1.5 mt-1">
          <span
            className={`text-[10px] px-1.5 py-0.5 rounded ${reasonStyle.bg} border ${reasonStyle.border} ${reasonStyle.text}`}
          >
            {reasonLabel}
          </span>
          {!compact && (
            <span className="text-[10px] text-[#8888aa]">
              {repository.full_name}
            </span>
          )}
          <span className="text-[10px] text-[#8888aa]">
            {timeAgo(updated_at)}
          </span>
        </div>
      </div>
    </div>
  );

  if (isInternalLink) {
    return (
      <Link href={`${internalUrl}?reason=${reason}`}>
        {content}
      </Link>
    );
  }

  return (
    <a href={internalUrl} target="_blank" rel="noopener noreferrer">
      {content}
    </a>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/notifications/notification-item.tsx
git commit -m "feat(notifications): add shared notification item component"
```

---

### Task 9: Notification Dropdown Component

**Files:**
- Create: `src/components/notifications/notification-dropdown.tsx`

- [ ] **Step 1: Create the component**

```typescript
// src/components/notifications/notification-dropdown.tsx
"use client";
import Link from "next/link";
import { Bell, RefreshCw, Loader2 } from "lucide-react";
import { NotificationItem } from "./notification-item";
import { useNotifications, useMarkAsRead, useMarkAllRead } from "@/hooks/use-notifications";

interface NotificationDropdownProps {
  onRefresh: () => void;
  isRefreshing?: boolean;
}

export function NotificationDropdown({
  onRefresh,
  isRefreshing = false,
}: NotificationDropdownProps) {
  const { data, isLoading } = useNotifications({ all: false, perPage: 15 });
  const markAsRead = useMarkAsRead();
  const markAllRead = useMarkAllRead();

  const items = data?.items ?? [];

  // Group by repo
  const grouped = items.reduce(
    (acc: Record<string, typeof items>, item: (typeof items)[0]) => {
      const repo = item.repository.full_name;
      if (!acc[repo]) acc[repo] = [];
      acc[repo].push(item);
      return acc;
    },
    {} as Record<string, typeof items>
  );

  return (
    <div className="absolute right-0 top-full mt-2 w-[400px] bg-[#12121f] border border-[#2a2a3a] rounded-xl shadow-lg shadow-black/50 overflow-hidden z-50">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-[#2a2a3a]">
        <span className="text-sm font-semibold text-[#e0e0ff]">
          Notifications
        </span>
        <div className="flex items-center gap-2">
          <button
            onClick={() => markAllRead.mutate(undefined)}
            disabled={markAllRead.isPending || items.length === 0}
            className="text-[11px] text-[#8888aa] hover:text-[#e0e0ff] disabled:opacity-50"
          >
            Mark all read
          </button>
          <button
            onClick={onRefresh}
            disabled={isRefreshing}
            className="text-[#00f0ff] hover:text-[#00f0ff]/80 disabled:opacity-50"
          >
            {isRefreshing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="max-h-[400px] overflow-y-auto">
        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="w-5 h-5 text-[#00f0ff] animate-spin" />
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10">
            <Bell className="w-6 h-6 text-[#8888aa]/30 mb-2" />
            <p className="text-sm text-[#8888aa]">All caught up</p>
          </div>
        ) : (
          Object.entries(grouped).map(([repo, repoItems]) => (
            <div key={repo}>
              <div className="px-4 py-1.5 text-[11px] text-[#8888aa] uppercase tracking-wider bg-[#16162a]/50">
                {repo}
              </div>
              {repoItems.map((item: (typeof items)[0]) => (
                <NotificationItem
                  key={item.id}
                  {...item}
                  onMarkAsRead={(id) => markAsRead.mutate(id)}
                  compact
                />
              ))}
            </div>
          ))
        )}
      </div>

      {/* Footer */}
      <div className="px-4 py-2.5 border-t border-[#2a2a3a] text-center">
        <Link
          href="/notifications"
          className="text-xs text-[#00f0ff] hover:text-[#00f0ff]/80"
        >
          View all notifications
        </Link>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/notifications/notification-dropdown.tsx
git commit -m "feat(notifications): add notification dropdown panel"
```

---

### Task 10: Notification Bell Component

**Files:**
- Create: `src/components/notifications/notification-bell.tsx`

- [ ] **Step 1: Create the component**

```typescript
// src/components/notifications/notification-bell.tsx
"use client";
import { useState, useRef, useEffect } from "react";
import { Bell } from "lucide-react";
import { useUnreadCount } from "@/hooks/use-notifications";
import { NotificationDropdown } from "./notification-dropdown";
import { useQueryClient } from "@tanstack/react-query";

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { data } = useUnreadCount();
  const queryClient = useQueryClient();
  const count = data?.count ?? 0;

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener("mousedown", handleClickOutside);
      return () =>
        document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [open]);

  const handleRefresh = () => {
    queryClient.invalidateQueries({
      queryKey: ["notifications-unread-count"],
    });
    queryClient.invalidateQueries({ queryKey: ["notifications"] });
  };

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(!open)}
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs transition-colors ${
          count > 0
            ? "bg-[#00f0ff]/10 border border-[#00f0ff]/20 text-[#00f0ff] hover:bg-[#00f0ff]/20"
            : "bg-gray-800/50 border border-gray-700/50 text-[#8888aa] hover:text-[#e0e0ff]"
        }`}
        title={count > 0 ? `${count} unread notifications` : "No unread notifications"}
      >
        <Bell className="w-3.5 h-3.5" />
        {count > 0 && (
          <span className="px-1.5 py-0.5 bg-[#ff2d95] text-white text-[10px] font-bold rounded-full min-w-[18px] text-center">
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>

      {open && (
        <NotificationDropdown
          onRefresh={handleRefresh}
        />
      )}
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/notifications/notification-bell.tsx
git commit -m "feat(notifications): add notification bell with badge and dropdown toggle"
```

---

### Task 11: Notification Context Banner

**Files:**
- Create: `src/components/notifications/notification-context-banner.tsx`

- [ ] **Step 1: Create the component**

```typescript
// src/components/notifications/notification-context-banner.tsx
"use client";
import { useState } from "react";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { X, Bell } from "lucide-react";
import { getReasonMessage } from "@/lib/notification-url-resolver";

interface NotificationContextBannerProps {
  subjectType: string; // "PullRequest" | "Issue" | etc.
}

const REASON_BANNER_COLORS: Record<string, { bg: string; border: string; text: string }> = {
  review_requested: {
    bg: "bg-[#ff2d95]/5",
    border: "border-[#ff2d95]/20",
    text: "text-[#ff2d95]",
  },
  mention: {
    bg: "bg-[#ff6e27]/5",
    border: "border-[#ff6e27]/20",
    text: "text-[#ff6e27]",
  },
  assign: {
    bg: "bg-[#ff6e27]/5",
    border: "border-[#ff6e27]/20",
    text: "text-[#ff6e27]",
  },
  author: {
    bg: "bg-[#b44dff]/5",
    border: "border-[#b44dff]/20",
    text: "text-[#b44dff]",
  },
};

const DEFAULT_COLORS = {
  bg: "bg-[#00f0ff]/5",
  border: "border-[#00f0ff]/20",
  text: "text-[#00f0ff]",
};

export function NotificationContextBanner({
  subjectType,
}: NotificationContextBannerProps) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [dismissed, setDismissed] = useState(false);

  const reason = searchParams.get("reason");
  if (!reason || dismissed) return null;

  const message = getReasonMessage(reason, subjectType);
  const colors = REASON_BANNER_COLORS[reason] || DEFAULT_COLORS;

  const handleDismiss = () => {
    setDismissed(true);
    // Clean up the URL param
    const params = new URLSearchParams(searchParams.toString());
    params.delete("reason");
    const newUrl = params.toString()
      ? `${pathname}?${params.toString()}`
      : pathname;
    router.replace(newUrl, { scroll: false });
  };

  return (
    <div
      className={`flex items-center gap-2 px-4 py-2 rounded-lg mb-4 ${colors.bg} border ${colors.border}`}
    >
      <Bell className={`w-3.5 h-3.5 ${colors.text}`} />
      <span className={`text-sm flex-1 ${colors.text}`}>{message}</span>
      <button
        onClick={handleDismiss}
        className={`${colors.text} hover:opacity-70`}
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/notifications/notification-context-banner.tsx
git commit -m "feat(notifications): add context banner for notification destination pages"
```

---

## Chunk 5: Notifications Page

### Task 12: Full Notifications Page

**Files:**
- Create: `src/app/(dashboard)/notifications/page.tsx`

- [ ] **Step 1: Create the page**

```typescript
// src/app/(dashboard)/notifications/page.tsx
"use client";
import { useState } from "react";
import { Bell, Loader2, RefreshCw } from "lucide-react";
import { NotificationItem } from "@/components/notifications/notification-item";
import {
  useNotifications,
  useMarkAsRead,
  useMarkAllRead,
} from "@/hooks/use-notifications";
import { useQueryClient } from "@tanstack/react-query";
import type { NotificationPriority } from "@/lib/notification-priority";

export default function NotificationsPage() {
  const [showAll, setShowAll] = useState(false);
  const [priorityFilter, setPriorityFilter] = useState<
    NotificationPriority | "all"
  >("all");
  const [page, setPage] = useState(1);

  const { data, isLoading, isFetching } = useNotifications({
    all: showAll,
    page,
    perPage: 30,
  });
  const markAsRead = useMarkAsRead();
  const markAllRead = useMarkAllRead();
  const queryClient = useQueryClient();

  const allItems = data?.items ?? [];
  const hasMore = data?.hasMore ?? false;

  // Client-side priority filter
  const items =
    priorityFilter === "all"
      ? allItems
      : allItems.filter(
          (item: { priority: NotificationPriority }) =>
            item.priority === priorityFilter
        );

  const handleRefresh = () => {
    queryClient.invalidateQueries({ queryKey: ["notifications"] });
    queryClient.invalidateQueries({
      queryKey: ["notifications-unread-count"],
    });
  };

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-bold text-[#e0e0ff]">Notifications</h1>
        <div className="flex items-center gap-3">
          <button
            onClick={() => markAllRead.mutate(undefined)}
            disabled={markAllRead.isPending || items.length === 0}
            className="text-xs px-3 py-1.5 rounded-lg bg-[#16162a] border border-[#2a2a3a] text-[#8888aa] hover:text-[#e0e0ff] disabled:opacity-50 transition-colors"
          >
            Mark all read
          </button>
          <button
            onClick={handleRefresh}
            disabled={isFetching}
            className="text-xs px-2.5 py-1.5 rounded-lg bg-[#16162a] border border-[#2a2a3a] text-[#00f0ff] hover:bg-[#00f0ff]/10 disabled:opacity-50 transition-colors"
          >
            {isFetching ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex items-center gap-2 mb-4">
        {/* Unread / All toggle */}
        <div className="flex items-center bg-[#16162a] border border-[#2a2a3a] rounded-lg p-0.5">
          <button
            onClick={() => {
              setShowAll(false);
              setPage(1);
            }}
            className={`px-3 py-1 text-xs rounded-md transition-all ${
              !showAll
                ? "bg-[#00f0ff]/15 text-[#00f0ff] border border-[#00f0ff]/30"
                : "text-[#8888aa] hover:text-[#e0e0ff] border border-transparent"
            }`}
          >
            Unread
          </button>
          <button
            onClick={() => {
              setShowAll(true);
              setPage(1);
            }}
            className={`px-3 py-1 text-xs rounded-md transition-all ${
              showAll
                ? "bg-[#00f0ff]/15 text-[#00f0ff] border border-[#00f0ff]/30"
                : "text-[#8888aa] hover:text-[#e0e0ff] border border-transparent"
            }`}
          >
            All
          </button>
        </div>

        {/* Priority filter */}
        <div className="flex items-center gap-1 ml-2">
          {(
            [
              { key: "all", label: "All priorities" },
              { key: "urgent", label: "Urgent" },
              { key: "high", label: "High" },
              { key: "normal", label: "Normal" },
              { key: "low", label: "Low" },
            ] as const
          ).map(({ key, label }) => (
            <button
              key={key}
              onClick={() => setPriorityFilter(key)}
              className={`px-2.5 py-1 text-xs rounded-md transition-all ${
                priorityFilter === key
                  ? "bg-[#00f0ff]/15 text-[#00f0ff] border border-[#00f0ff]/30"
                  : "text-[#8888aa] hover:text-[#e0e0ff] border border-transparent"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Notification list */}
      <div className="bg-[#16162a] border border-[#2a2a3a] rounded-xl overflow-hidden">
        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-5 h-5 text-[#00f0ff] animate-spin" />
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12">
            <Bell className="w-8 h-8 text-[#8888aa]/30 mb-3" />
            <p className="text-sm text-[#8888aa]">
              {showAll ? "No notifications" : "All caught up"}
            </p>
          </div>
        ) : (
          <>
            {items.map(
              (item: {
                id: string;
                reason: string;
                subject: { title: string; type: string; url: string };
                repository: {
                  full_name: string;
                  owner: string;
                  name: string;
                };
                unread: boolean;
                updated_at: string;
                priority: NotificationPriority;
                internalUrl: string;
                isInternalLink: boolean;
              }) => (
                <div
                  key={item.id}
                  className="border-b border-[#2a2a3a] last:border-b-0"
                >
                  <NotificationItem
                    {...item}
                    onMarkAsRead={(id) => markAsRead.mutate(id)}
                  />
                </div>
              )
            )}
          </>
        )}
      </div>

      {/* Load more */}
      {hasMore && (
        <div className="mt-4">
          <button
            onClick={() => setPage((p) => p + 1)}
            disabled={isFetching}
            className="w-full py-2 text-xs font-medium text-[#00f0ff] bg-[#00f0ff]/5 border border-[#00f0ff]/20 rounded-lg hover:bg-[#00f0ff]/10 transition-all disabled:opacity-50"
          >
            {isFetching ? "Loading..." : "Load more"}
          </button>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Verify the page renders**

Run: `npm run dev`
Navigate to `http://localhost:6809/notifications`
Expected: Page renders with filters and empty state (or notifications if logged in).

- [ ] **Step 3: Commit**

```bash
git add src/app/(dashboard)/notifications/page.tsx
git commit -m "feat(notifications): add full notifications management page"
```

---

## Chunk 6: Integration

### Task 13: Wire Bell into AppShell Header

**Files:**
- Modify: `src/components/layout/app-shell.tsx`

- [ ] **Step 1: Read the current file**

Read `src/components/layout/app-shell.tsx` to verify current structure.

- [ ] **Step 2: Add NotificationBell import and component**

Add import:
```typescript
import { NotificationBell } from "./notification-bell-wrapper";
```

Wait — the bell uses React Query hooks which need a client component. The AppShell is already `"use client"`, so we can import directly:

```typescript
import { NotificationBell } from "@/components/notifications/notification-bell";
```

Add `<NotificationBell />` between `<SearchBar />` and `<AIStatusIndicator />` in the top bar:

```tsx
<div className="sticky top-0 z-30 flex items-center justify-between gap-4 px-6 lg:px-8 py-2 bg-[#0a0a14]/80 backdrop-blur-sm border-b border-gray-800/50">
  <SearchBar />
  <div className="flex items-center gap-3">
    <NotificationBell />
    <AIStatusIndicator />
  </div>
</div>
```

Note: Wrap the right side in a flex container to keep bell and AI indicator together.

- [ ] **Step 3: Commit**

```bash
git add src/components/layout/app-shell.tsx
git commit -m "feat(notifications): add notification bell to app shell header"
```

---

### Task 14: Add Context Banner to PR Detail Page

**Files:**
- Modify: `src/app/(viewer)/[owner]/[repo]/pulls/[number]/page.tsx`

- [ ] **Step 1: Read the current PR detail page**

Read the file to find where to insert the banner.

- [ ] **Step 2: Add the context banner**

Add import:
```typescript
import { NotificationContextBanner } from "@/components/notifications/notification-context-banner";
```

Add the banner after the back link and before the header:
```tsx
{/* Back link */}
<Link href={...} className={...}>
  <ArrowLeft ... />
  Back to Pull Requests
</Link>

{/* Notification context */}
<NotificationContextBanner subjectType="PullRequest" />

{/* Header */}
<div className="mb-6">
```

- [ ] **Step 3: Commit**

```bash
git add src/app/(viewer)/[owner]/[repo]/pulls/[number]/page.tsx
git commit -m "feat(notifications): add notification context banner to PR detail page"
```

---

### Task 15: Final Verification

- [ ] **Step 1: Type check**

Run: `npx tsc --noEmit`
Expected: No errors.

- [ ] **Step 2: Run existing tests**

Run: `npx vitest run`
Expected: All existing tests pass. No regressions.

- [ ] **Step 3: Manual end-to-end verification**

1. Header bar shows notification bell between search and AI status
2. Bell displays unread count badge (or no badge if 0)
3. Click bell → dropdown opens with notifications grouped by repo
4. Click a notification → navigates to internal PR page with context banner showing
5. "Mark all read" clears unread state
6. Manual refresh button (↻) fetches fresh data
7. Click outside dropdown → closes it
8. Navigate to `/notifications` → full page with filters, priority filter, load more
9. Unread/All toggle works
10. Priority filter filters the list

- [ ] **Step 4: Final commit if any fixes needed**

```bash
git add -A
git commit -m "fix(notifications): address verification issues"
```
