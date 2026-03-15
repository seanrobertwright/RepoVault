# Phase 1: Cleanup and Quick Wins - Research

**Researched:** 2026-03-15
**Domain:** Next.js App Router UI modifications, client-side filtering, terminal cleanup
**Confidence:** HIGH

## Summary

Phase 1 involves four distinct work areas: (1) removing the dead terminal feature (route, nav link, redirect), (2) making stats bar counts clickable as toggle filters for starred/forked repos, (3) adding a language dropdown filter to the stats bar, and (4) adding a data freshness timestamp above the comparison table. All work is constrained to existing components with well-understood patterns.

The codebase uses Next.js 16.1.6 with App Router, React 19, Tailwind CSS 4, and a cyberpunk/synthwave theme. Filtering is already implemented client-side in `dashboard-client.tsx` via a `filters` state array of `FilterChip` objects, making it straightforward to add new filter types. The comparison table is a pure presentational component that needs a timestamp label added above it.

**Primary recommendation:** Implement all changes within existing component patterns. No new libraries needed. Use `next.config.ts` redirects for the terminal redirect. Extend the existing `FilterChip` system with new filter types for starred/forked. Use the Repo model's `updatedAt` field as the data freshness source.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- Stats bar counts (starred, forked) are clickable toggle filters -- click to activate, click again to clear
- Starred and forked filters are combinable (both can be active simultaneously)
- Language filter also combines with stat filters -- all three can stack (e.g., starred + forked + Python)
- Active filter state shown via neon glow + underline treatment on the stat, consistent with cyberpunk theme
- Language dropdown lives inside the stats bar alongside stat counts -- all filter controls in one row
- Dropdown populated with all languages present in user's repos, sorted by frequency (most common first)
- Fully combinable with starred/forked filters
- "Data as of" timestamp displayed above the comparison table, right-aligned
- Timestamp reflects when the GitHub API data was last fetched/cached (not page load time)
- Format: relative + absolute -- e.g., "Data as of: 2 hours ago (Mar 15, 2026 2:30 PM)" -- relative for quick glance, absolute for precision
- Full purge: remove terminal route, sidebar nav link, any Docker/terminal utility code, related API routes, and all imports/references
- /terminal URL redirects to dashboard (/) rather than 404 -- friendlier for any stale bookmarks

### Claude's Discretion
- Exact neon glow/underline CSS treatment for active filters
- Language dropdown component choice (native select vs custom styled dropdown)
- Redirect implementation approach (Next.js middleware vs route-level redirect)
- Relative time library choice or custom implementation

### Deferred Ideas (OUT OF SCOPE)
None -- discussion stayed within phase scope.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| CLEAN-01 | Web terminal feature and all related code removed (route, nav link, Docker refs) | Terminal page at `src/app/(dashboard)/terminal/page.tsx`, nav link in `sidebar.tsx` line 35, Terminal icon import line 19. Redirect via `next.config.ts` redirects array. |
| FILT-01 | User can click starred count in stats bar to filter repos by starred status | StatsBar component at `stats-bar.tsx` needs onClick handlers. DashboardClient already has FilterChip-based filtering with `source` type support. Repos have `source: "star"` field. |
| FILT-02 | User can click forked count in stats bar to filter repos by forked status | Same mechanism as FILT-01. Repos have `source: "fork"` field. Filter logic in `dashboard-client.tsx` lines 47-49 already handles source filters. |
| FILT-03 | User can select a language from a dropdown to filter repos by language | Filter logic in `dashboard-client.tsx` lines 42-45 already handles language filters. Need to add dropdown UI to StatsBar and pass language list from DashboardClient. |
| COMP-01 | Comparison table shows data freshness timestamp ("Data as of: [date]") | Repo model has `updatedAt` field (Prisma `@updatedAt`). Compare page fetches repos server-side. Pass max `updatedAt` to ComparisonTable or CompareClient as freshness timestamp. |
</phase_requirements>

## Standard Stack

### Core (already in project)
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Next.js | 16.1.6 | App Router, pages, API routes, redirects | Project framework |
| React | 19.2.3 | UI components, hooks (useState, useMemo, useCallback) | Project framework |
| Tailwind CSS | 4.2.1 | Styling with cyberpunk theme | Project styling |
| Lucide React | 0.575.0 | Icons (Star, GitFork, Code2, ChevronDown, etc.) | Project icon library |
| Prisma | 7.4.1 | ORM, database queries, `updatedAt` timestamps | Project ORM |

### No New Libraries Needed

All phase 1 work uses existing dependencies. Specifically:
- **Relative time formatting:** The codebase already has `timeAgo()` and `formatTimeAgo()` functions (in `comparison-table.tsx` and elsewhere). Reuse or extract a shared utility. No need for `date-fns` or `dayjs`.
- **Dropdown:** Use a custom styled dropdown with native `<select>` or a Tailwind-styled custom dropdown. No headless UI library needed for a single dropdown.
- **Redirects:** Use `next.config.ts` `redirects` array -- built into Next.js, no library needed.

## Architecture Patterns

### Recommended Project Structure (no new files beyond replacements)
```
src/
  app/
    (dashboard)/
      terminal/          # DELETE entirely
      compare/
        page.tsx          # MODIFY: pass freshness timestamp to client
        compare-client.tsx # MODIFY: pass timestamp to ComparisonTable
  components/
    dashboard/
      stats-bar.tsx       # MODIFY: add click handlers, active state, language dropdown
      dashboard-client.tsx # MODIFY: wire stat click filters, pass languages to StatsBar
    compare/
      comparison-table.tsx # MODIFY: add "Data as of" label above table
    layout/
      sidebar.tsx          # MODIFY: remove terminal nav item and Terminal icon import
  next.config.ts          # MODIFY: add redirects for /terminal -> /
```

### Pattern 1: Stats Bar as Filter Controls
**What:** Transform stats bar from display-only to interactive filter controls. StatsBar receives callback props for filter toggling and active filter state.
**When to use:** When a display component needs to become interactive without refactoring into a different component.
**Example:**
```typescript
// Extended StatsBarProps
interface StatsBarProps {
  totalRepos: number;
  starredCount: number;
  forkedCount: number;
  languageCount: number;
  // New filter props
  activeFilters: { starred: boolean; forked: boolean; language: string | null };
  onToggleStarred: () => void;
  onToggleForked: () => void;
  onLanguageChange: (language: string | null) => void;
  languages: { name: string; count: number }[];
}
```

### Pattern 2: Filter State in DashboardClient
**What:** DashboardClient already manages `filters: FilterChip[]` state. The new starred/forked filters should integrate with this existing system, using the `source` filter type that is already handled in the filtering logic (lines 47-49).
**When to use:** When adding new filter dimensions to an existing filter system.
**Example:**
```typescript
// Toggle starred filter in DashboardClient
const handleToggleStarred = useCallback(() => {
  setFilters(prev => {
    const existing = prev.find(f => f.type === "source" && f.label === "star");
    if (existing) {
      return prev.filter(f => f.id !== existing.id);
    }
    return [...prev, { id: "source-star", label: "star", type: "source" }];
  });
}, []);
```

### Pattern 3: Next.js Redirects for Dead Routes
**What:** Use `next.config.ts` `redirects` to redirect `/terminal` to `/` with a permanent (308) redirect. This is preferred over middleware because it is declarative and does not add runtime overhead.
**When to use:** For removing routes that may have stale bookmarks.
**Example:**
```typescript
// next.config.ts
const nextConfig: NextConfig = {
  output: "standalone",
  redirects: async () => [
    {
      source: "/terminal",
      destination: "/",
      permanent: true,
    },
  ],
  // ... rest of config
};
```

### Pattern 4: Data Freshness from Prisma updatedAt
**What:** The Repo model has `updatedAt DateTime @updatedAt` which auto-updates on any write. The most recent `updatedAt` across the repos in a comparison indicates when data was last synced from GitHub.
**When to use:** When showing "data as of" without a dedicated freshness tracking field.
**Example:**
```typescript
// In compare/page.tsx server component
const latestUpdate = rawRepos.length > 0
  ? new Date(Math.max(...rawRepos.map(r => r.updatedAt.getTime()))).toISOString()
  : null;

// Pass to client
<CompareClient allRepos={repos} savedComparisons={savedComparisons} dataAsOf={latestUpdate} />
```

### Anti-Patterns to Avoid
- **Separate filter state for stats bar:** Do NOT create parallel filter state in StatsBar. Keep all filter state in DashboardClient and pass active state down as props.
- **Overengineering the dropdown:** Do NOT install a headless UI library for a single language dropdown. A styled `<select>` or simple custom dropdown is sufficient.
- **Using page load time as freshness:** The user explicitly decided the timestamp reflects API data fetch time, not page load. Use `updatedAt` from the database.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Relative time formatting | Custom relative time function from scratch | Reuse existing `timeAgo()` from `comparison-table.tsx` or extract to shared utility | Already exists in the codebase with the right format |
| Redirect for dead route | Custom middleware redirect handler | `next.config.ts` `redirects` array | Built-in, declarative, zero runtime cost |
| Filter chip system | New filter state management | Existing `FilterChip` type + `filters` state in `dashboard-client.tsx` | Already handles language and source filter types |

**Key insight:** The existing filter infrastructure already handles `source` and `language` filter types. The main work is wiring the StatsBar UI to toggle these filters, not building new filtering logic.

## Common Pitfalls

### Pitfall 1: Forgetting the FilterChip Visual on Stats Bar
**What goes wrong:** Adding click handlers to StatsBar but not showing which stats are active, leading to confusion about filter state.
**Why it happens:** The neon glow/underline treatment is a new visual pattern not yet in StatsBar.
**How to avoid:** Pass `activeFilters` state down to StatsBar and apply conditional CSS classes for active state (neon glow + underline).
**Warning signs:** Clicking a stat toggles the filter but the stat card looks the same.

### Pitfall 2: Double-Counting Starred+Forked Repos
**What goes wrong:** A repo that is both starred and forked (starred takes priority per import logic line 38-39) only appears as `source: "star"`. Clicking "forked" won't show it.
**Why it happens:** The import route deduplicates: if a repo is both starred and forked, it keeps `source: "star"`.
**How to avoid:** This is actually correct behavior per the data model. The "forked" filter should use `source === "fork"` since that's how repos are classified. Document this in the UI if needed.
**Warning signs:** User expects a repo to appear under "forked" but it's classified as "star".

### Pitfall 3: Language Dropdown Not Updating with Filters
**What goes wrong:** Language dropdown shows languages from all repos, but after activating starred/forked filter, irrelevant languages still appear.
**Why it happens:** Language list computed from `initialRepos` instead of being responsive to active filters.
**How to avoid:** Compute language list from `initialRepos` (all repos) so the dropdown stays stable. Changing the dropdown based on active filters would be confusing UX -- users expect a stable language list.
**Warning signs:** Language list changing size when toggling starred/forked filters.

### Pitfall 4: Terminal Cleanup Missing Imports
**What goes wrong:** Terminal route deleted but `Terminal` icon still imported in `sidebar.tsx`, causing build warnings or unused import lint errors.
**Why it happens:** Incomplete cleanup -- removing the nav item but not the import.
**How to avoid:** Remove the `Terminal` import from `sidebar.tsx` (line 19) alongside removing the nav item (line 35).
**Warning signs:** Lint warnings about unused imports.

### Pitfall 5: Comparison Freshness Timestamp Source
**What goes wrong:** Using `createdAt` instead of `updatedAt` for data freshness, showing when the repo was first imported rather than last synced.
**Why it happens:** Confusion between `createdAt` (first import) and `updatedAt` (last sync).
**How to avoid:** Use `updatedAt` from the Repo model, which updates on every import sync via the upsert operation.
**Warning signs:** Timestamp showing dates from weeks/months ago that never change.

## Code Examples

### Stats Bar Active Filter Treatment (Discretion: neon glow + underline)
```typescript
// Conditional active styles for clickable stat cards
const isActive = /* from activeFilters prop */;
const activeStyles = isActive ? {
  borderColor: `${stat.color}80`,
  boxShadow: `0 0 15px ${stat.color}40, inset 0 0 15px ${stat.color}10`,
  borderBottom: `2px solid ${stat.color}`,
} : {};
```

### Language Dropdown (Discretion: custom styled dropdown)
```typescript
// Recommendation: custom styled <select> matching cyberpunk theme
// Native <select> is accessible by default, keyboard navigable, mobile-friendly
<select
  value={activeLanguage || ""}
  onChange={(e) => onLanguageChange(e.target.value || null)}
  className="bg-[#16162a] border border-[#39ff14]/30 rounded-lg px-3 py-2 text-sm text-[#e0e0ff] appearance-none cursor-pointer"
  style={{ /* neon styling */ }}
>
  <option value="">All Languages</option>
  {languages.map(lang => (
    <option key={lang.name} value={lang.name}>
      {lang.name} ({lang.count})
    </option>
  ))}
</select>
```

### Freshness Timestamp (Dual Format)
```typescript
// Relative + absolute format per user decision
function formatFreshness(isoDate: string): string {
  const date = new Date(isoDate);
  const relative = timeAgo(isoDate); // reuse existing timeAgo
  const absolute = date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  return `${relative} (${absolute})`;
}

// Usage above comparison table, right-aligned
<div className="flex justify-end mb-2">
  <span className="text-xs text-[#8888aa]">
    Data as of: {formatFreshness(dataAsOf)}
  </span>
</div>
```

### Next.js Redirect Config
```typescript
// next.config.ts - add redirects
const nextConfig: NextConfig = {
  output: "standalone",
  redirects: async () => [
    {
      source: "/terminal",
      destination: "/",
      permanent: true,
    },
  ],
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "avatars.githubusercontent.com",
      },
    ],
  },
};
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Next.js pages directory redirects | App Router `next.config.ts` redirects | Next.js 13+ | Same config format, works with App Router |
| Custom redirect middleware | `next.config.ts` `redirects` array | Always available | Declarative, no runtime cost |

**Deprecated/outdated:**
- The terminal feature (iframe to localhost:7681) is being removed entirely. No replacement planned.

## Open Questions

1. **Freshness timestamp for comparison repos specifically**
   - What we know: `updatedAt` on Repo model updates on every import sync. The compare page fetches specific repos.
   - What's unclear: Should the timestamp reflect the freshness of only the repos IN the comparison, or ALL user repos? Using max `updatedAt` of compared repos is more accurate.
   - Recommendation: Use `max(updatedAt)` from only the repos currently displayed in the comparison table. This is the most truthful representation.

2. **Stale bookmarks beyond /terminal**
   - What we know: Only `/terminal` is being removed.
   - What's unclear: Are there any other dead routes or bookmarks to handle?
   - Recommendation: Only redirect `/terminal` as specified. No other routes are being removed in this phase.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | None detected |
| Config file | none -- see Wave 0 |
| Quick run command | N/A |
| Full suite command | N/A |

### Phase Requirements -> Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| CLEAN-01 | Terminal route removed, redirect works | smoke (manual) | `curl -s -o /dev/null -w "%{http_code}" http://localhost:6809/terminal` | N/A |
| FILT-01 | Starred count click filters repo list | manual-only | Visual verification: click starred stat, repo list shows only starred repos | N/A |
| FILT-02 | Forked count click filters repo list | manual-only | Visual verification: click forked stat, repo list shows only forked repos | N/A |
| FILT-03 | Language dropdown filters repo list | manual-only | Visual verification: select language, repo list shows only that language | N/A |
| COMP-01 | Comparison table shows freshness label | manual-only | Visual verification: open comparison, "Data as of" label visible above table | N/A |

### Sampling Rate
- **Per task commit:** `npm run build` (type-check and build verification)
- **Per wave merge:** `npm run build && npm run lint`
- **Phase gate:** Build succeeds, lint passes, manual verification of all 5 success criteria

### Wave 0 Gaps
- No test framework installed -- all phase 1 requirements are UI-only and best verified manually or with future E2E tests
- `npm run build` serves as the automated verification (catches type errors, missing imports, broken references)
- `npm run lint` catches unused imports from terminal cleanup

## Sources

### Primary (HIGH confidence)
- Direct codebase analysis of all affected files (stats-bar.tsx, dashboard-client.tsx, filter-chips.tsx, comparison-table.tsx, sidebar.tsx, terminal/page.tsx, compare/page.tsx, next.config.ts, prisma/schema.prisma)
- CONTEXT.md user decisions
- REQUIREMENTS.md requirement definitions

### Secondary (MEDIUM confidence)
- Next.js `redirects` config pattern -- standard Next.js feature, verified in next.config.ts type definition

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - no new libraries needed, all existing code analyzed
- Architecture: HIGH - extending existing patterns (FilterChip, StatsBar props, comparison table layout)
- Pitfalls: HIGH - identified from direct code analysis (import dedup logic, updatedAt vs createdAt, unused imports)

**Research date:** 2026-03-15
**Valid until:** 2026-04-15 (stable -- no fast-moving dependencies involved)
