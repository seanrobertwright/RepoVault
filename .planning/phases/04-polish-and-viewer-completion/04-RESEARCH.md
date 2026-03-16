# Phase 4: Polish and Viewer Completion - Research

**Researched:** 2026-03-16
**Domain:** Next.js URL state sync, GitHub Branches API, github.dev integration, viewer wiring, repo deduplication
**Confidence:** HIGH

## Summary

Phase 4 covers five distinct work areas: (1) URL filter persistence using query string params for the dashboard, (2) a Management tab in GitHubViewerPane showing branches and settings deep-links, (3) a github.dev shortcut button in the Code tab, (4) wiring GitHubViewerPane into All Repos, Collections, and Trending pages, and (5) repo deduplication on dashboard/All Repos.

All work areas use existing patterns already established in Phases 1-3. The URL sync is the most technically nuanced piece, requiring careful integration with Next.js App Router's `useSearchParams` and `useRouter`. The Management tab follows the exact same pattern as CommitsTab/IssuesTab. The viewer wiring and dedup are straightforward data/component composition tasks.

**Primary recommendation:** Use `useSearchParams` + `router.push` for URL sync (Next.js App Router standard), reuse `cachedGitHubFetch` for branches API, and implement dedup as a client-side `Map<string, RepoCardData>` merge in dashboard-client.tsx.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- Query string params for each filter type: `?starred=1&forked=1&language=Python&tags=frontend,backend&q=react`
- Filters restore silently on page load from URL -- no toast or animation, just filtered results with active chips
- Each filter toggle pushes a new browser history entry -- back button undoes last filter change
- Search query (`q=`) also persists in URL alongside filter params
- Tag filters persist as comma-separated `tags=` param, using AND logic per Phase 1 decision
- Invalid filter params (e.g., language not in repo set) show empty state with active chip visible so user can clear it -- no silent dropping
- New "Management" tab added to GitHubViewerPane
- Branch list: Compact list with branch name and default branch badge -- no last commit info (avoids extra API calls)
- Settings deep-links: Grouped card below branches with icon + label links in a compact grid (General/gear, Collaborators/people, Branch protection/shield, Danger zone/warning)
- All settings links open GitHub in a new tab
- Non-owned repos: Show branch list only, hide settings links section entirely
- Uses existing ETag caching infrastructure from Phase 3 for branch API calls
- github.dev button positioned top-right of Code tab header area
- Styled as icon + text label: "Open in github.dev" with neon accent
- Always shown regardless of repo visibility -- github.dev handles its own auth
- Opens `https://github.dev/{owner}/{repo}` in a new tab
- All Repos page: Wire to open GitHubViewerPane (same slide-in viewer as dashboard)
- Collections page: Wire collection repo cards to open GitHubViewerPane
- Trending page: Wire trending repo cards to open GitHubViewerPane (coexists with Phase 2 action buttons)
- Dashboard and All Repos pages deduplicate repos that appear as both starred and forked
- Dedup by GitHub repo fullName (owner/repo) -- merge into single card showing both star and fork badges
- Clicking starred filter OR forked filter matches the combined card
- Both source indicators visible on the merged card

### Claude's Discretion
- Next.js URL sync implementation approach (useSearchParams, window.history, or router)
- Management tab icon choices and exact grid layout
- Branch list loading/empty states
- Dedup merge strategy in the data layer (client-side vs server-side)
- github.dev button icon choice
- How to detect repo ownership for settings link visibility

### Deferred Ideas (OUT OF SCOPE)
- Tags page: Add Tag functionality -- User wants easy bulk tag creation without excessive clicking. New capability -- belongs in its own phase.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| FILT-04 | Active filters persist in URL query string for bookmarkable filtered views | URL sync architecture pattern, useSearchParams + router.push approach, FilterChip-to-URL serialization |
| VIEW-04 | User can view branches and access repo settings via deep-links in a Management tab | GitHub Branches API, cachedGitHubFetch reuse, ManagementTab component pattern, ownership detection |
| VIEW-05 | User can open repo in github.dev editor from the Code tab | github.dev URL format, button placement in FileTreeBrowser header |
</phase_requirements>

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Next.js | 16.1.6 | App Router, useSearchParams, useRouter | Already the app framework |
| React | 19.2.3 | UI components, hooks | Already in use |
| lucide-react | (installed) | Icons for Management tab, github.dev button | Already used across all components |
| Tailwind CSS | (installed) | Cyberpunk/synthwave styling | Already the styling approach |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `cachedGitHubFetch` (internal) | N/A | ETag-cached GitHub API calls | Branch list API calls |
| `next/navigation` | 16.1.6 | useSearchParams, useRouter, usePathname | URL filter sync |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| useSearchParams + router.push | window.history.pushState | Direct history manipulation is lower-level but bypasses Next.js awareness of URL state; useSearchParams is App Router standard |
| Client-side dedup | Server-side dedup in page.tsx | Server-side is cleaner but source field is set at import time; client-side gives more flexibility for badge display |

## Architecture Patterns

### Recommended Project Structure
```
src/
  app/api/github/branches/route.ts    # NEW: Branch list proxy with cachedGitHubFetch
  components/github-viewer/
    GitHubViewerPane.tsx               # MODIFY: Add "management" to Tab type, add tab entry
    ManagementTab.tsx                  # NEW: Branch list + settings deep-links
    FileTreeBrowser.tsx                # MODIFY: Add github.dev button to header
  app/(dashboard)/
    dashboard-client.tsx               # MODIFY: URL sync hooks, dedup logic
    repos/all-repos-client.tsx         # MODIFY: Add viewer state + GitHubViewerPane + dedup
    trending/trending-client.tsx       # MODIFY: Add viewer state + GitHubViewerPane
    collections/[id]/page.tsx          # MODIFY: Convert to client wrapper for viewer support
```

### Pattern 1: URL Filter Sync (FILT-04)
**What:** Bidirectional sync between React filter state and URL query params
**When to use:** Dashboard page with bookmarkable filter state

**Implementation approach (Claude's discretion: useSearchParams + router.push):**

```typescript
// In dashboard-client.tsx
import { useSearchParams, useRouter, usePathname } from "next/navigation";

// Read initial filters from URL on mount
const searchParams = useSearchParams();
const router = useRouter();
const pathname = usePathname();

// Initialize state from URL (run once)
function parseFiltersFromURL(params: URLSearchParams): FilterChip[] {
  const chips: FilterChip[] = [];
  if (params.get("starred") === "1") chips.push({ id: "source-star", label: "star", type: "source" });
  if (params.get("forked") === "1") chips.push({ id: "source-fork", label: "fork", type: "source" });
  const lang = params.get("language");
  if (lang) chips.push({ id: `language-${lang}`, label: lang, type: "language" });
  const tags = params.get("tags");
  if (tags) {
    tags.split(",").filter(Boolean).forEach(t => {
      chips.push({ id: `tag-${t}`, label: t, type: "tag" });
    });
  }
  return chips;
}

// Write filters to URL (on every filter change)
function serializeFiltersToURL(filters: FilterChip[], search: string): string {
  const params = new URLSearchParams();
  if (filters.some(f => f.type === "source" && f.label === "star")) params.set("starred", "1");
  if (filters.some(f => f.type === "source" && f.label === "fork")) params.set("forked", "1");
  const lang = filters.find(f => f.type === "language");
  if (lang) params.set("language", lang.label);
  const tags = filters.filter(f => f.type === "tag").map(f => f.label);
  if (tags.length) params.set("tags", tags.join(","));
  if (search.trim()) params.set("q", search.trim());
  const qs = params.toString();
  return qs ? `?${qs}` : pathname;
}

// Push URL on filter change (creates history entry for back button)
useEffect(() => {
  const url = serializeFiltersToURL(filters, search);
  router.push(url, { scroll: false });
}, [filters, search]);
```

**Key details:**
- `router.push` creates a new history entry (back button undoes last filter change)
- `{ scroll: false }` prevents page jumping
- Initial state derived from `useSearchParams()` on first render
- `useState` initializer reads from URL: `useState(() => parseFiltersFromURL(searchParams))`
- Invalid params (e.g., language not in repo list) remain as active chips but produce empty results -- user can see and clear them

**Important: Suspense boundary required.** `useSearchParams()` in Next.js App Router requires the component to be wrapped in `<Suspense>`. The dashboard page.tsx server component should wrap `<DashboardClient>` in `<Suspense>`.

### Pattern 2: Management Tab (VIEW-04)
**What:** New tab component following existing tab pattern (like CommitsTab, IssuesTab)
**When to use:** GitHubViewerPane Management tab

```typescript
// ManagementTab.tsx
interface ManagementTabProps {
  owner: string;
  name: string;
  defaultBranch?: string;
  onRateLimitUpdate?: (remaining: number, reset: number) => void;
}

// Fetch branches via /api/github/branches?owner=X&repo=Y
// Display compact list with default branch badge
// Settings deep-links section (conditionally shown based on ownership)
```

**GitHub Branches API:** `GET /repos/{owner}/{repo}/branches?per_page=100`
- Returns: `[{ name: string, protected: boolean }]`
- ETag supported -- use `cachedGitHubFetch`
- No extra API call needed for last commit (per user decision)

**Ownership detection (Claude's discretion):** Compare `githubInfo.owner.login` against the authenticated user's GitHub username. The `GitHubViewerPane` already fetches `githubInfo` which includes `owner.login`. Pass this and the current user's login to `ManagementTab`. The authenticated user's GitHub login is available from the session (auth callback exposes it). Alternatively, check `repo.permissions?.admin` from the GitHub API response -- but the simpler approach is comparing owner login since this is a personal tool.

### Pattern 3: Viewer Wiring (All Repos, Collections, Trending)
**What:** Add GitHubViewerPane to pages that currently lack it
**When to use:** All Repos, Collections detail, Trending pages

The dashboard already has the canonical pattern:
```typescript
const [selectedRepo, setSelectedRepo] = useState<RepoCardData | null>(null);
const handleViewerOpen = useCallback((repo: RepoCardData) => setSelectedRepo(repo), []);
const handleViewerClose = useCallback(() => setSelectedRepo(null), []);

// In JSX:
<RepoGrid repos={filteredRepos} onViewerOpen={handleViewerOpen} />
{selectedRepo && <GitHubViewerPane repo={selectedRepo} onClose={handleViewerClose} />}
```

**Page-specific notes:**
- **All Repos (`all-repos-client.tsx`):** Simple -- add state + import GitHubViewerPane, pass `onViewerOpen` to `<RepoGrid>`
- **Collections detail (`[id]/page.tsx`):** Currently a server component. Needs a thin client wrapper component to hold viewer state. Extract repo grid into a `CollectionDetailClient` component.
- **Trending (`trending-client.tsx`):** Cards are custom (not RepoGrid). Need to add a click handler to the repo card area (not the action buttons) that opens the viewer. The `Recommendation` type needs to be adapted to `RepoCardData` format for the viewer.

### Pattern 4: Repo Deduplication
**What:** Merge repos that appear as both starred and forked into a single card
**When to use:** Dashboard and All Repos pages

**Client-side approach (Claude's discretion: client-side):**
```typescript
function deduplicateRepos(repos: RepoCardData[]): RepoCardData[] {
  const byFullName = new Map<string, RepoCardData>();
  for (const repo of repos) {
    const existing = byFullName.get(repo.fullName);
    if (existing) {
      // Merge: keep the one with more info, combine sources
      // Mark as "both" source or similar
      existing.source = "both"; // or handle in rendering
    } else {
      byFullName.set(repo.fullName, { ...repo });
    }
  }
  return Array.from(byFullName.values());
}
```

**Rendering considerations:**
- `RepoCard` currently shows a single source badge. With dedup, cards marked "both" need to show both Star and Fork badges.
- Filter matching: a "both" card should match when either `starred` or `forked` filter is active
- The source field in RepoCardData is `string` type, so adding "both" as a value is straightforward
- `sourceConfig` in repo-card.tsx needs a new `both` entry showing both icons

### Anti-Patterns to Avoid
- **Don't use `window.history.pushState` directly** -- it bypasses Next.js and `useSearchParams` won't re-render on changes
- **Don't fetch per-branch commit info** -- user explicitly decided against this to avoid extra API calls
- **Don't silently drop invalid URL params** -- show the chip so user can clear it manually
- **Don't add viewer state to server components** -- always use a client wrapper component

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| URL param parsing/serialization | Custom string splitting | `URLSearchParams` API | Handles encoding, edge cases |
| Browser history management | Manual `history.pushState` | Next.js `router.push` | Keeps Next.js state in sync |
| GitHub API caching | Custom fetch + cache | `cachedGitHubFetch` | ETag support already built |
| Viewer slide-in panel | New modal/panel | `GitHubViewerPane` | Already handles animation, scroll lock, escape key |

## Common Pitfalls

### Pitfall 1: useSearchParams Suspense Requirement
**What goes wrong:** Runtime error "useSearchParams() should be wrapped in a suspense boundary" in Next.js App Router
**Why it happens:** Next.js 14+ (and 16.x) requires Suspense boundary for `useSearchParams` in client components rendered by server components
**How to avoid:** Wrap `<DashboardClient>` in `<Suspense>` in the server component `page.tsx`
**Warning signs:** Hydration error or build-time warning

### Pitfall 2: Infinite URL Update Loop
**What goes wrong:** Filter state change triggers URL update, which triggers useSearchParams change, which triggers filter state change
**Why it happens:** Bidirectional sync without a guard
**How to avoid:** Use a `useRef` flag or compare serialized URL before pushing. Alternatively, derive filters from URL as the single source of truth (URL is the state, filters are derived) -- but this conflicts with the existing `useState` pattern. Best approach: only push URL in the effect that watches `filters` state changes, and only read URL on initial mount.
**Warning signs:** Browser freezing, console showing rapid re-renders

### Pitfall 3: Trending Repos Missing RepoCardData Fields
**What goes wrong:** `Recommendation` interface from trending doesn't match `RepoCardData` -- missing `id`, `tags`, `lastActivityAt`, `latestRelease`, `source`
**Why it happens:** Trending repos aren't in Prisma, so they lack database fields
**How to avoid:** Create an adapter function that maps `Recommendation` to `RepoCardData` with synthetic/default values (e.g., `id: github:${fullName}`, `source: "trending"`, `tags: []`)
**Warning signs:** TypeScript compilation errors when passing to GitHubViewerPane

### Pitfall 4: Collection Detail Page Is Server Component
**What goes wrong:** Can't add `useState` for viewer in a server component
**Why it happens:** `collections/[id]/page.tsx` is currently a pure server component with Prisma queries
**How to avoid:** Keep the server component for data fetching, extract a `CollectionDetailClient` that receives repos as props and adds viewer state
**Warning signs:** "useState is not allowed in Server Components" error

### Pitfall 5: github.dev Button in Wrong Scope
**What goes wrong:** Button placed outside FileTreeBrowser but needs owner/name props
**Why it happens:** The github.dev button goes in the Code tab header, but the Code tab is `FileTreeBrowser` which already receives owner/name
**How to avoid:** Add the button inside `FileTreeBrowser`'s breadcrumb header area (top-right), since the component already has `owner` and `name` props
**Warning signs:** Prop drilling or duplicate data

## Code Examples

### GitHub Branches API Route
```typescript
// src/app/api/github/branches/route.ts
import { NextRequest, NextResponse } from "next/server";
import { auth, type SessionWithToken } from "@/lib/auth";
import { cachedGitHubFetch } from "@/lib/github-cache";

export async function GET(request: NextRequest) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const owner = request.nextUrl.searchParams.get("owner");
  const repo = request.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json({ error: "owner and repo required" }, { status: 400 });
  }

  const url = `https://api.github.com/repos/${owner}/${repo}/branches?per_page=100`;
  const result = await cachedGitHubFetch(url, session.accessToken);

  return NextResponse.json({
    items: result.data,
    rateLimitRemaining: result.rateLimitRemaining,
    rateLimitReset: result.rateLimitReset,
  });
}
```

### github.dev Button
```typescript
// Inside FileTreeBrowser breadcrumb header area
<a
  href={`https://github.dev/${owner}/${name}`}
  target="_blank"
  rel="noopener noreferrer"
  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#00f0ff]/10 border border-[#00f0ff]/30 text-[#00f0ff] hover:bg-[#00f0ff]/20 transition-all ml-auto"
>
  <ExternalLink className="w-3.5 h-3.5" />
  Open in github.dev
</a>
```

### Settings Deep-Links Grid
```typescript
// Settings links for owned repos in ManagementTab
const settingsLinks = [
  { href: `https://github.com/${owner}/${name}/settings`, icon: Settings, label: "General" },
  { href: `https://github.com/${owner}/${name}/settings/access`, icon: Users, label: "Collaborators" },
  { href: `https://github.com/${owner}/${name}/settings/branches`, icon: Shield, label: "Branch Rules" },
  { href: `https://github.com/${owner}/${name}/settings#danger-zone`, icon: AlertTriangle, label: "Danger Zone" },
];
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `getServerSideProps` URL params | `useSearchParams` + App Router | Next.js 13+ (2023) | Must use App Router hooks, not legacy patterns |
| `router.replace` for URL updates | `router.push` for history entries | N/A (design choice) | Back button undoes filter changes per user decision |

## Open Questions

1. **How to pass authenticated user's GitHub login to ManagementTab for ownership check?**
   - What we know: The session has user.id (Prisma ID), and the GitHub account table has the provider account info. The `githubInfo.owner.login` has the repo owner.
   - What's unclear: Whether the GitHub username is directly on the session or needs a separate lookup.
   - Recommendation: Check if `session.user.name` or a custom session field holds the GitHub login. If not, the `/api/github/branches` route can include an `isOwner` flag by comparing the authenticated user's GitHub login (from the account table) against the repo owner. This avoids client-side complexity.

2. **Collection detail page viewer wiring -- how to handle the Prisma-to-client boundary?**
   - What we know: `[id]/page.tsx` is a server component doing Prisma queries. Viewer needs client state.
   - What's unclear: Whether to make the whole page a client component or keep server/client split.
   - Recommendation: Keep server component for data fetching. Create `CollectionDetailClient` that receives `repos` and `collectionInfo` as props. Minimal change.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | None detected -- no test directory or config |
| Config file | none -- see Wave 0 |
| Quick run command | N/A |
| Full suite command | N/A |

### Phase Requirements to Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| FILT-04 | URL params serialize/deserialize correctly | unit | N/A | No test infra |
| FILT-04 | Filters restore from URL on page load | manual-only | Manual: navigate to URL with params, verify filters active | N/A |
| FILT-04 | Back button undoes last filter change | manual-only | Manual: toggle filter, press back, verify previous state | N/A |
| VIEW-04 | Branch list loads and displays | manual-only | Manual: open viewer, click Management tab | N/A |
| VIEW-04 | Settings links hidden for non-owned repos | manual-only | Manual: open non-owned repo viewer, verify no settings | N/A |
| VIEW-05 | github.dev button opens correct URL | manual-only | Manual: click button, verify github.dev opens | N/A |

### Sampling Rate
- **Per task commit:** Manual verification against acceptance criteria
- **Per wave merge:** Full manual walkthrough of all 3 requirements
- **Phase gate:** All 3 success criteria verified manually

### Wave 0 Gaps
- No test infrastructure exists in this project. All verification is manual.
- URL param serialization/deserialization functions could be unit tested if a test framework were added, but adding test infra is out of scope for this phase.

## Sources

### Primary (HIGH confidence)
- Project source code: `dashboard-client.tsx`, `GitHubViewerPane.tsx`, `FileTreeBrowser.tsx`, `github-cache.ts` -- direct code review
- Project source code: `all-repos-client.tsx`, `trending-client.tsx`, `collections-client.tsx`, `collections/[id]/page.tsx` -- direct code review
- Project source code: `CommitsTab.tsx`, `/api/github/commits/route.ts` -- established patterns for new tab + API route
- CONTEXT.md decisions -- user-locked implementation choices

### Secondary (MEDIUM confidence)
- Next.js App Router `useSearchParams` behavior: documented in Next.js official docs, Suspense requirement is standard for Next.js 14+/16.x
- GitHub REST API `/repos/{owner}/{repo}/branches`: standard endpoint, well-documented
- github.dev URL format `https://github.dev/{owner}/{repo}`: standard GitHub feature

### Tertiary (LOW confidence)
- None -- all findings based on direct code review or well-established APIs

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH -- all libraries already in use, no new dependencies
- Architecture: HIGH -- all patterns follow existing codebase conventions (tab components, API proxy routes, viewer wiring)
- Pitfalls: HIGH -- identified from direct code analysis (Suspense requirement, server component limitation, type mismatches)

**Research date:** 2026-03-16
**Valid until:** 2026-04-16 (stable -- no fast-moving dependencies)
