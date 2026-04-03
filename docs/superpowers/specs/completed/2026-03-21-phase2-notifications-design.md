# Phase 2: Notifications — Design Spec

**Date:** 2026-03-21
**Goal:** Notification center with heuristic-based prioritization so the user never needs to check GitHub for what needs attention.

---

## Decisions

- **Prioritization:** Heuristic-based (rule on `reason` field), not AI. Upgradeable to AI later by swapping the priority function.
- **Polling:** 60s interval for unread count + manual refresh button.
- **Dropdown vs Page:** Dropdown is a preview (latest 15 unread, grouped by repo). Full page is the management experience (filters, bulk actions, all notifications).
- **Navigation:** Clicking a notification navigates internally with `?reason=` query param. Destination pages show a context banner ("You were asked to review this PR").

---

## API Routes

All routes use the existing `withGitHubSession` + Octokit pattern.

| Method | Route | Purpose |
|--------|-------|---------|
| GET | `/api/github/notifications` | List notifications. Query params: `all` (bool), `participating` (bool), `page`, `per_page`. Returns items with heuristic priority attached. Uses ETag caching via `If-Modified-Since`. |
| GET | `/api/github/notifications/unread-count` | Lightweight unread count for bell badge. Returns `{ count: number }`. |
| PATCH | `/api/github/notifications/[threadId]/read` | Mark single notification as read. |
| PUT | `/api/github/notifications/read-all` | Mark all as read. Optional `repo` query param to scope. |

### Response Shape (GET /notifications)

```typescript
interface NotificationItem {
  id: string;
  reason: string; // review_requested, mention, assign, subscribed, author, etc.
  subject: {
    title: string;
    type: "PullRequest" | "Issue" | "Commit" | "Release" | "Discussion";
    url: string; // GitHub API URL
  };
  repository: {
    full_name: string; // "owner/repo"
    owner: string;
    name: string;
  };
  unread: boolean;
  updated_at: string;
  // Added by our API (not from GitHub):
  priority: "urgent" | "high" | "normal" | "low";
  internalUrl: string; // Resolved internal route
}
```

---

## Heuristic Priority Function

Pure function: `(notification) => priority`. Applied server-side in the list API.

| Priority | Conditions |
|----------|------------|
| **Urgent** | `reason` in (`review_requested`, `security_alert`) OR (`reason` = `ci_activity` AND subject is your PR) |
| **High** | `reason` in (`mention`, `assign`, `author`) |
| **Normal** | `reason` in (`subscribed`, `comment`, `state_change`, `team_mention`) |
| **Low** | Everything else (`manual`, unknown reasons) |

Sort order: urgent → high → normal → low, then by `updated_at` descending within each tier.

---

## URL Resolution

Converts GitHub API URLs to internal RepoVault routes.

| GitHub API Pattern | Internal Route |
|-------------------|----------------|
| `repos/{owner}/{repo}/pulls/{n}` | `/{owner}/{repo}/pulls/{n}` |
| `repos/{owner}/{repo}/issues/{n}` | External link (issues page not built yet) |
| `repos/{owner}/{repo}/commits/{sha}` | `/{owner}/{repo}` (repo viewer) |
| `repos/{owner}/{repo}/releases/{id}` | External link (releases not built yet) |

For unresolvable URLs, fall back to the repo page or external GitHub link.

---

## Components

### `notification-bell.tsx`
- Location: Header bar, between SearchBar and AIStatusIndicator
- Displays bell icon with unread count badge (pink badge, #ff2d95)
- Polls `/api/github/notifications/unread-count` every 60s
- Manual refresh button (↻) resets the polling timer
- Click toggles the dropdown open/closed
- Click outside closes dropdown

### `notification-dropdown.tsx`
- Anchored below the bell, right-aligned
- Header: "Notifications" title + "Mark all read" button + refresh button
- Body: Latest 15 unread notifications grouped by repo
- Each item rendered by `notification-item.tsx`
- Footer: "View all notifications" link to `/notifications`
- Empty state: "All caught up" message

### `notification-item.tsx`
- Shared component used by both dropdown and full page
- Layout: priority dot | type icon | title + reason tag + relative time
- Priority dot colors: urgent=#ff2d95, high=#ff6e27, normal=#00f0ff, low=#8888aa
- Type icons: PR=GitPullRequest, Issue=Circle, Commit=GitCommit, etc.
- Reason tags: styled per reason (review_requested=pink, mention=orange, subscribed=cyan)
- Click navigates to `internalUrl` with `?reason={reason}` param
- Click also marks as read via API

### `notification-context-banner.tsx`
- Reads `?reason=` query param from URL
- Shows a subtle banner at top of PR/issue detail pages
- Messages: "You were asked to review this PR", "You were mentioned", "You were assigned", etc.
- Dismissible (X button removes it and cleans the URL param)
- Cyberpunk styled: subtle background tint matching the reason color

### `/notifications` page (`src/app/(dashboard)/notifications/page.tsx`)
- Full notification management view
- Filters bar: Unread / All toggle, repo dropdown filter, priority filter
- Bulk "Mark all read" button (optionally scoped to filtered repo)
- Notification list using `notification-item.tsx`
- Sorted by priority tier then recency
- Pagination (load more button)
- Empty state per filter combination

---

## Integration Points

### AppShell (`src/components/layout/app-shell.tsx`)
Add `NotificationBell` to the top bar:
```
SearchBar | NotificationBell | AIStatusIndicator
```

### PR Detail Page
Add `NotificationContextBanner` at the top of the page (reads `?reason=` param).

### React Query Hooks (`src/hooks/use-notifications.ts`)
New hook file:
- `useUnreadCount()` — polls every 60s, query key `["notifications-unread-count"]`
- `useNotifications(filters)` — paginated list, query key `["notifications", ...filters]`
- `useMarkAsRead()` — mutation, invalidates both queries
- `useMarkAllRead()` — mutation, invalidates both queries

---

## File Structure

### New Files
| File | Responsibility |
|------|---------------|
| `src/app/api/github/notifications/route.ts` | List notifications with priority |
| `src/app/api/github/notifications/unread-count/route.ts` | Unread count for badge |
| `src/app/api/github/notifications/[threadId]/read/route.ts` | Mark single as read |
| `src/app/api/github/notifications/read-all/route.ts` | Mark all as read |
| `src/app/(dashboard)/notifications/page.tsx` | Full notifications page |
| `src/hooks/use-notifications.ts` | React Query hooks |
| `src/lib/notification-priority.ts` | Heuristic priority function |
| `src/lib/notification-url-resolver.ts` | GitHub API URL → internal route |
| `src/components/notifications/notification-bell.tsx` | Header bell + badge |
| `src/components/notifications/notification-dropdown.tsx` | Dropdown panel |
| `src/components/notifications/notification-item.tsx` | Shared notification row |
| `src/components/notifications/notification-context-banner.tsx` | Context banner for destination pages |

### Modified Files
| File | Changes |
|------|---------|
| `src/components/layout/app-shell.tsx` | Add NotificationBell to header bar |
| `src/app/(viewer)/[owner]/[repo]/pulls/[number]/page.tsx` | Add NotificationContextBanner |
