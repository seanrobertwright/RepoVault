# Phase 11: Sorting and Auto GitHub Sync - Research

**Researched:** 2026-03-24
**Domain:** Client-side sorting UX, background data sync, user settings persistence
**Confidence:** HIGH

## Summary

Phase 11 adds two distinct features: (1) a sort dropdown for repo lists across all repo-listing pages, and (2) automatic GitHub data sync on dashboard load with configurable staleness threshold. Both features integrate into a well-established Next.js 16 + React 19 + Prisma + Zustand codebase with existing Radix UI components.

The sort feature is straightforward client-side work. The codebase already has `@radix-ui/react-dropdown-menu` with `DropdownMenuRadioGroup` and `DropdownMenuRadioItem` components -- the exact pattern needed for a single-selection sort dropdown with checkmarks. Sort state persists in localStorage via Zustand (the project already uses `zustand/middleware/persist` for the dashboard store).

The auto-sync feature requires a new database model for user settings (sync interval, last-synced timestamp), a new API route to check/update sync status, and client-side logic on the dashboard page to trigger sync when data is stale. The existing `ImportButton` already calls the four import endpoints (`/api/import/owned`, `/api/import/stars`, `/api/import/forks`, `/api/import/releases`) sequentially -- the auto-sync reuses this exact flow but triggers it automatically based on staleness.

**Primary recommendation:** Build the sort dropdown as a shared component using `DropdownMenuRadioGroup`, persist sort preference in the existing Zustand dashboard store, and create a `UserSettings` Prisma model for sync interval + last-synced timestamp.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- Dropdown menu pattern ("Sort: A-Z" with chevron, opens list of options)
- Sort preference persisted in localStorage across sessions
- Sort dropdown appears on ALL repo list pages (dashboard, all repos, trending, scout, projects)
- Sort options: Name (A-Z), Name (Z-A), Stars (high-to-low), Forks (high-to-low), Activity (most recent first)
- "Activity" = last pushed date (pushedAt field from GitHub, stored as `lastActivityAt` in DB)
- Stars and Forks are high-to-low only; Activity is newest-first only
- Default sort when no preference saved: A-Z (alphabetical)
- Auto-sync triggers on dashboard load only (not other pages)
- Checks if data is older than user-configured threshold (default: 1 day)
- During sync: show stale data immediately with "Syncing..." indicator, update in place when complete
- On sync failure: show toast notification ("Sync failed, showing cached data")
- Scope: all repos in the vault (starred, forked, owned, and trending)
- Last-synced timestamp displayed as relative time ("2 hours ago", "3 days ago")
- Sync interval configured via preset dropdown on Settings page: 1 hour, 6 hours, 1 day (default), 3 days, 7 days, Never
- Sync interval setting stored in database (user settings), not localStorage
- Sort dropdown should follow pattern: `[Sort: A-Z v]` with checkmark on active option
- "Never" option allows users to disable auto-sync entirely
- Last-synced date and time also displayed below re-sync button

### Claude's Discretion
- Exact placement of sort dropdown in the search/filter row
- Exact placement of last-synced time and re-sync button on dashboard
- Loading indicator style during sync
- Error toast duration and styling

### Deferred Ideas (OUT OF SCOPE)
None
</user_constraints>

## Standard Stack

### Core (Already in Project)
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `@radix-ui/react-dropdown-menu` | ^2.1.16 | Sort dropdown with radio items | Already installed, has `RadioGroup`/`RadioItem` with checkmark indicators |
| `@radix-ui/react-select` | ^2.2.6 | Settings sync interval dropdown | Already installed, better for form-style selects (settings page) |
| `zustand` | ^5.0.12 | Sort preference persistence in localStorage | Already used for dashboard store with `persist` middleware |
| `prisma` | ^7.4.1 | UserSettings model for sync config | Already used for all data models |
| `lucide-react` | ^0.575.0 | Icons (ChevronDown, ArrowUpDown, RefreshCw, Check) | Already used throughout |

### Supporting (Already in Project)
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| Toast system | Custom (`src/components/ui/toast.tsx`) | Sync failure notifications | On sync error |
| `@tanstack/react-query` | ^5.91.3 | Could be used for sync state management | Available but not required -- simple useState/useEffect sufficient |

### No New Dependencies Required
All needed libraries are already installed. No `npm install` needed.

## Architecture Patterns

### New Files
```
src/
├── components/
│   └── dashboard/
│       └── sort-dropdown.tsx          # Shared sort dropdown component
├── app/
│   ├── (dashboard)/
│   │   └── dashboard-client.tsx       # Modified: add sort + auto-sync
│   │   └── repos/
│   │       └── all-repos-client.tsx   # Modified: add sort
│   │   └── trending/
│   │       └── trending-client.tsx    # Modified: add sort
│   │   └── scout/                     # Modified: add sort (if it has repo list)
│   │   └── projects/
│   │       └── [id]/                  # Modified: add sort to project detail
│   │   └── settings/
│   │       └── settings-client.tsx    # Modified: add sync interval section
│   └── api/
│       └── settings/
│           └── sync/
│               └── route.ts           # GET/PUT user sync settings
prisma/
└── schema.prisma                      # Add UserSettings model
```

### Pattern 1: Sort Dropdown Component (Radix DropdownMenu RadioGroup)
**What:** A reusable `<SortDropdown>` component using existing shadcn/radix dropdown primitives.
**When to use:** On every repo-listing page.
**Example:**
```typescript
// src/components/dashboard/sort-dropdown.tsx
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { ChevronDown } from "lucide-react";

export type SortOption = "name-asc" | "name-desc" | "stars" | "forks" | "activity";

const SORT_LABELS: Record<SortOption, string> = {
  "name-asc": "Name (A-Z)",
  "name-desc": "Name (Z-A)",
  "stars": "Stars",
  "forks": "Forks",
  "activity": "Activity",
};

interface SortDropdownProps {
  value: SortOption;
  onChange: (value: SortOption) => void;
}

export function SortDropdown({ value, onChange }: SortDropdownProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex items-center gap-1.5 px-3 py-2 text-sm ...">
        Sort: {SORT_LABELS[value]}
        <ChevronDown className="w-3.5 h-3.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Sort by</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup value={value} onValueChange={(v) => onChange(v as SortOption)}>
          {Object.entries(SORT_LABELS).map(([key, label]) => (
            <DropdownMenuRadioItem key={key} value={key}>
              {label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
```

### Pattern 2: Sort Preference in Zustand Store
**What:** Add `sortPreference` to the existing `useDashboardStore` (already uses `persist` middleware with localStorage).
**When to use:** Store and retrieve sort preference across sessions.
**Example:**
```typescript
// Extend existing src/stores/dashboard-store.ts
interface DashboardState {
  // ... existing fields
  sortPreference: SortOption;
  setSortPreference: (sort: SortOption) => void;
}

// In the create() call, add:
sortPreference: "name-asc",
setSortPreference: (sort) => set({ sortPreference: sort }),
```

### Pattern 3: Client-Side Sort Application
**What:** A `useMemo` sort function applied after filtering, before rendering.
**When to use:** In every repo-listing client component.
**Example:**
```typescript
const sortedRepos = useMemo(() => {
  const sorted = [...filteredRepos];
  switch (sortPreference) {
    case "name-asc":
      return sorted.sort((a, b) => a.name.localeCompare(b.name));
    case "name-desc":
      return sorted.sort((a, b) => b.name.localeCompare(a.name));
    case "stars":
      return sorted.sort((a, b) => b.stargazersCount - a.stargazersCount);
    case "forks":
      return sorted.sort((a, b) => b.forksCount - a.forksCount);
    case "activity":
      return sorted.sort((a, b) => {
        const aTime = a.lastActivityAt ? new Date(a.lastActivityAt).getTime() : 0;
        const bTime = b.lastActivityAt ? new Date(b.lastActivityAt).getTime() : 0;
        return bTime - aTime;
      });
    default:
      return sorted;
  }
}, [filteredRepos, sortPreference]);
```

### Pattern 4: UserSettings Prisma Model
**What:** New database model to store per-user sync configuration.
**When to use:** For sync interval setting and last-synced timestamp.
**Example:**
```prisma
model UserSettings {
  id            String   @id @default(cuid())
  userId        String   @unique
  syncInterval  Int      @default(86400000)  // milliseconds, default 1 day
  lastSyncedAt  DateTime?
  user          User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  updatedAt     DateTime @updatedAt
}
```
Note: Also add `userSettings UserSettings?` relation on the `User` model.

### Pattern 5: Auto-Sync on Dashboard Load
**What:** `useEffect` in `DashboardClient` that checks staleness and triggers background sync.
**When to use:** Only on dashboard page load.
**Example:**
```typescript
useEffect(() => {
  async function checkAndSync() {
    // 1. Fetch user sync settings from API
    const res = await fetch("/api/settings/sync");
    const settings = await res.json();

    // 2. Check if sync interval is "never" (value 0 or -1)
    if (settings.syncInterval <= 0) return;

    // 3. Check staleness
    const lastSynced = settings.lastSyncedAt ? new Date(settings.lastSyncedAt).getTime() : 0;
    const now = Date.now();
    if (now - lastSynced < settings.syncInterval) return;

    // 4. Trigger sync (show indicator, call import endpoints, update lastSyncedAt)
    setSyncing(true);
    try {
      await fetch("/api/import/owned", { method: "POST" });
      await fetch("/api/import/stars", { method: "POST" });
      await fetch("/api/import/forks", { method: "POST" });
      await fetch("/api/import/releases", { method: "POST" });
      await fetch("/api/settings/sync", { method: "PUT", body: JSON.stringify({ lastSyncedAt: new Date() }) });
      // Refresh data (router.refresh() to re-run server component)
      router.refresh();
    } catch {
      // Show toast
    } finally {
      setSyncing(false);
    }
  }
  checkAndSync();
}, []);
```

### Pattern 6: Relative Time Display
**What:** Simple utility function for relative timestamps.
**When to use:** Displaying "last synced 2 hours ago" on dashboard.
**Example:**
```typescript
function formatRelativeTime(date: Date): string {
  const now = Date.now();
  const diff = now - date.getTime();
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);

  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes !== 1 ? "s" : ""} ago`;
  if (hours < 24) return `${hours} hour${hours !== 1 ? "s" : ""} ago`;
  return `${days} day${days !== 1 ? "s" : ""} ago`;
}
```
Note: The `repo-card.tsx` already has a `formatTimeAgo` function -- reuse or extract to shared utility.

### Anti-Patterns to Avoid
- **Sorting in the server component query:** The sort is a client-side preference that changes without page reload. Keep `orderBy` in Prisma as-is (server fetches all repos once), apply sort in the client.
- **Creating separate sort components per page:** Build ONE `SortDropdown` component, import everywhere.
- **Using `useEffect` + `fetch` for sort state:** Sort is local UI state -- use Zustand, not API calls.
- **Polling for sync status:** Don't poll. Check staleness once on mount, sync if needed, done.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Dropdown with checkmarks | Custom dropdown | `DropdownMenuRadioGroup` / `DropdownMenuRadioItem` from existing shadcn | Already styled, accessible, animated, keyboard navigable |
| localStorage persistence | Manual `window.localStorage` | Zustand `persist` middleware (already used in dashboard-store) | Handles SSR hydration, serialization, key management |
| Toast notifications | Custom notification system | Existing `useToast` + `ToastProvider` | Already built, styled to theme |
| Select for settings | Custom dropdown | `@radix-ui/react-select` (already installed) | Form-style select appropriate for settings page |
| Relative time formatting | External library (date-fns, dayjs) | Simple utility function | Only need relative time, not full date library; `formatTimeAgo` already exists in `repo-card.tsx` |

## Common Pitfalls

### Pitfall 1: ToastProvider Not Available on Dashboard
**What goes wrong:** `useToast()` throws "must be used within a ToastProvider" on dashboard page.
**Why it happens:** Currently `ToastProvider` is only used locally in trending and project-detail pages, NOT at the layout level.
**How to avoid:** Either wrap `DashboardClient` with `ToastProvider`, or better yet, add `ToastProvider` to `AppShell` so all pages can use toasts.
**Warning signs:** Runtime error when sync fails and tries to show toast.

### Pitfall 2: Sort Not Applied on Trending/Scout Pages
**What goes wrong:** Sort dropdown appears but repos don't actually sort because trending/scout use different data shapes.
**Why it happens:** Trending repos come from API (ForYouRepo/ExploreRepo), not from Prisma. They have different field names.
**How to avoid:** The `recommendationToRepoCardData` adapter in trending-client already normalizes to `RepoCardData`. Sort by the same fields. But verify `lastActivityAt` is populated (it's set to `null` for trending repos).
**Warning signs:** Activity sort puts all trending repos at the bottom (null dates).

### Pitfall 3: Zustand Hydration Mismatch
**What goes wrong:** Server renders with default sort (A-Z), client hydrates with stored sort (e.g., Stars) -- React hydration mismatch warning.
**Why it happens:** Zustand persist loads from localStorage on client only.
**How to avoid:** Use the standard pattern: render with default on first render, let Zustand hydrate, apply stored sort. The existing dashboard store already handles this pattern -- the sort just needs to follow the same approach. Consider using `useEffect` to apply the stored sort after mount.
**Warning signs:** Console hydration warnings, brief flash of differently-ordered repos.

### Pitfall 4: Sync Triggering on Every Dashboard Navigation
**What goes wrong:** User navigates to dashboard, sync starts. Navigates away and back, sync starts again.
**Why it happens:** `useEffect` runs on every mount, and Next.js App Router remounts on navigation.
**How to avoid:** Use the `lastSyncedAt` timestamp check -- if sync completed within the interval, skip. The staleness check inherently prevents this. Additionally, use a module-level or sessionStorage flag to prevent re-triggering within the same browser session if sync is already in progress.
**Warning signs:** Multiple concurrent sync requests visible in network tab.

### Pitfall 5: Import Button vs Auto-Sync Conflict
**What goes wrong:** User clicks "Sync GitHub" button while auto-sync is already running, causing double imports.
**Why it happens:** ImportButton and auto-sync both call the same import endpoints independently.
**How to avoid:** Share sync state -- either through a shared Zustand store flag (`isSyncing`) or by disabling the ImportButton while auto-sync is in progress. The ImportButton should also update `lastSyncedAt` when it completes.
**Warning signs:** Duplicate API calls, inconsistent "last synced" timestamps.

### Pitfall 6: Page Refresh After Sync Shows Stale Server Data
**What goes wrong:** Auto-sync completes, but the dashboard still shows pre-sync data because the page was server-rendered with old data.
**Why it happens:** `initialRepos` prop comes from server component. After client-side sync, need to refresh.
**How to avoid:** Call `router.refresh()` after sync completes -- this re-runs the server component and passes new `initialRepos`.
**Warning signs:** Repos don't update visually after "sync complete" despite data being updated in DB.

## Code Examples

### Existing Repo Data Shape (verified from codebase)
```typescript
// src/components/dashboard/repo-card.tsx
export interface RepoCardData {
  id: string;
  name: string;
  owner: string;
  fullName: string;
  description: string | null;
  language: string | null;
  stargazersCount: number;
  forksCount: number;
  source: string;
  isFork?: boolean;
  lastActivityAt: string | null;  // ISO string, maps to pushed_at from GitHub
  latestRelease: string | null;
  url: string;
  tags?: { id: string; name: string; color: string }[];
}
```

### Existing Dashboard Store Pattern (verified from codebase)
```typescript
// src/stores/dashboard-store.ts
export const useDashboardStore = create<DashboardState>()(
  persist(
    (set) => ({
      // ... state and actions
    }),
    { name: "repovault-dashboard" }
  )
);
```

### Existing Import Flow (verified from codebase)
```typescript
// src/components/dashboard/import-button.tsx
// Calls these endpoints sequentially:
// POST /api/import/owned
// POST /api/import/stars
// POST /api/import/forks
// POST /api/import/releases
// Then: window.location.reload()
```

### Sync Interval Preset Values
```typescript
const SYNC_INTERVALS = [
  { label: "1 hour", value: 3600000 },
  { label: "6 hours", value: 21600000 },
  { label: "1 day", value: 86400000 },    // default
  { label: "3 days", value: 259200000 },
  { label: "7 days", value: 604800000 },
  { label: "Never", value: 0 },
];
```

### Pages That Need Sort Dropdown
| Page | Client Component | Has Repo List | Notes |
|------|-----------------|---------------|-------|
| Dashboard (`/`) | `DashboardClient` | Yes, `filteredRepos` via `useMemo` | Primary target, also gets auto-sync |
| All Repos (`/repos`) | `AllReposClient` | Yes, `filteredRepos` via `useMemo` | Simple -- add sort after filter |
| Trending (`/trending`) | `TrendingClient` | Yes, but separate For You + Explore sections | Sort each section independently |
| Scout (`/scout`) | `ScoutChat` | Repo results inline in chat | May not apply -- chat results are AI-ordered |
| Projects (`/projects/[id]`) | `ProjectDetailClient` | Yes, project repos list | Has existing sort (sortOrder) -- sort dropdown supplements |

**Scout page caveat:** The scout page is a chat interface where repos appear as AI search results. Adding a sort dropdown here may not make sense since the ordering is part of the AI response. Recommend SKIPPING scout page for sort, or only if there's a separate repo list view.

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Manual "Sync GitHub" button only | Auto-sync on load + manual button | This phase | Users get fresh data without manual action |
| No sort controls | Sort dropdown with localStorage persistence | This phase | Users can organize repos by preference |
| No user settings model | UserSettings Prisma model | This phase | Foundation for future per-user settings |

## Open Questions

1. **Scout page sort dropdown**
   - What we know: Scout is a chat interface, not a traditional repo list
   - What's unclear: Does the user expect sort controls on AI-generated chat results?
   - Recommendation: Skip scout page for sort dropdown. It doesn't have a traditional repo grid.

2. **ToastProvider placement**
   - What we know: Currently only in trending and project-detail pages, not in AppShell
   - What's unclear: Should we add it to AppShell globally (benefits all pages) or just wrap DashboardClient?
   - Recommendation: Add to AppShell globally -- this is a one-line change and benefits future features.

3. **Concurrent sync protection**
   - What we know: ImportButton and auto-sync could overlap
   - What's unclear: Best mechanism to share "syncing" state between components
   - Recommendation: Add `isSyncing` and `lastSyncedAt` to the Zustand dashboard store. Both ImportButton and auto-sync read/write this flag.

4. **Trending page repo data**
   - What we know: Trending repos have `lastActivityAt: null` when converted to RepoCardData
   - What's unclear: Whether trending repos should be sortable by activity
   - Recommendation: Allow it -- null dates sort to the bottom. This is intuitive behavior.

## Sources

### Primary (HIGH confidence)
- Codebase analysis: `src/components/ui/dropdown-menu.tsx` -- confirmed `DropdownMenuRadioGroup` and `DropdownMenuRadioItem` exports
- Codebase analysis: `src/stores/dashboard-store.ts` -- confirmed Zustand persist pattern with `repovault-dashboard` key
- Codebase analysis: `src/components/dashboard/import-button.tsx` -- confirmed import endpoint flow
- Codebase analysis: `prisma/schema.prisma` -- confirmed no existing UserSettings model, confirmed Repo model fields
- Codebase analysis: `src/components/dashboard/repo-card.tsx` -- confirmed `RepoCardData` interface with `lastActivityAt`, `stargazersCount`, `forksCount`
- Codebase analysis: `src/app/(dashboard)/dashboard-client.tsx` -- confirmed filtering/rendering pipeline
- Codebase analysis: `src/components/ui/toast.tsx` -- confirmed custom toast system with `ToastProvider`/`useToast`

### Secondary (MEDIUM confidence)
- Codebase analysis: All repo-listing pages examined for integration points

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - all libraries already installed and in use
- Architecture: HIGH - patterns follow existing codebase conventions exactly
- Pitfalls: HIGH - identified from direct codebase analysis, not speculation

**Research date:** 2026-03-24
**Valid until:** 2026-04-24 (stable -- all internal patterns)
