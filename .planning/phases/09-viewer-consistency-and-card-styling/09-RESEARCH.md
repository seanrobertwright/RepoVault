# Phase 9: Viewer Consistency and Card Styling - Research

**Researched:** 2026-03-22
**Domain:** React component unification, CSS design tokens, dead code removal
**Confidence:** HIGH

## Summary

This phase is a unification and cleanup effort -- no new capabilities. The codebase currently has three distinct card components (RepoCard, ProjectRepoCard, RepoSuggestionCard) and two viewer pane components (GitHubViewerPane slide-in, InlineGitHubViewer inline panel). The trending page also renders cards inline with custom JSX rather than using any shared component. Each card has independently hardcoded colors, borders, and hover states.

The existing globals.css already defines CSS custom properties for the synthwave-84 theme (neon-pink, neon-cyan, neon-purple, neon-green, neon-orange, neon-yellow) plus glow variants and a `.neon-border` utility class. This is the foundation for the shared visual token system. The project uses Tailwind CSS v4 with `@theme inline` integration, meaning CSS variables are already mapped to Tailwind utilities.

**Primary recommendation:** Create a single `UnifiedRepoCard` component that accepts a `RepoCardData` shape, use it everywhere, wire every card click to open GitHubViewerPane with the README tab, then aggressively delete dead code with `tsc --noEmit` verification at each step.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- Fully identical cards across all pages (dashboard, trending, projects, scout, all-repos) -- no contextual extras or page-specific variations
- Neon-bordered cards with subtle glow, consistent with synthwave-84/cyberpunk theme
- Single accent color for all card borders everywhere (no page-specific accent colors)
- Hover state: glow intensifies (brighter/wider border glow) -- no lift or translateY effects
- Always show all 7 tabs (Code, README, Issues, PRs, Commits, etc.) regardless of which page opened the pane
- Default active tab: README on every card click
- Always slide in from the right side on every page
- 100% identical behavior everywhere: same animation timing, same pane width, same default tab
- Delete RepoViewerPane and all its imports
- Also remove any full-page viewer routes that become unreachable after the switch to slide-in pane
- Remove InlineGitHubViewer if analysis shows it's unused after unification
- Aggressive orphan cleanup: remove types, hooks, and utilities that only served deleted components
- Run `tsc --noEmit` after each removal step to catch breakage early
- Clean swap to GitHubViewerPane -- no backwards compatibility shims or gradual migration
- Standardize props: every page must pass the same prop shape to GitHubViewerPane
- Card click behavior is 100% uniform across all pages

### Claude's Discretion
- Whether to swap content instantly or close-and-reopen when clicking a different card while pane is open (pick the smoothest UX)
- Whether to keep or remove the /(viewer) route group (blob viewer at /[owner]/[repo]/blob/...) -- decide based on whether it's linked to externally or needed for direct URL access
- Specific neon accent color choice (should complement synthwave-84 theme)

### Deferred Ideas (OUT OF SCOPE)
None -- discussion stayed within phase scope
</user_constraints>

## Standard Stack

### Core (already in project)
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Next.js | 16.1.6 | App router, route groups | Already the framework |
| React | 19.2.3 | Component architecture | Already in use |
| Tailwind CSS | 4.2.1 | Utility-first CSS with `@theme inline` | Already integrated with CSS vars |
| lucide-react | 0.575.0 | Icons | Already used across all cards |

### Supporting (already in project)
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| react-resizable-panels | 4.7.3 | Split view in projects | Currently used by project detail only -- will be removed since projects page switches to slide-in pane |
| @dnd-kit/sortable | 10.0.0 | Drag-to-reorder project repos | Stays -- used by SortableRepoCard wrapper |

### Not Needed
No new dependencies required. This is pure refactoring.

## Architecture Patterns

### Current State: What Exists

**Card Components (4 distinct implementations):**

| Component | Location | Used By | Styling |
|-----------|----------|---------|---------|
| `RepoCard` | `src/components/dashboard/repo-card.tsx` | Dashboard, All Repos, Collections | Pink border, cyan hover glow, has RepoThumbnail bg |
| `ProjectRepoCard` | `src/components/projects/project-repo-card.tsx` | Project detail page | Purple hover, status badge, notes editor, readme preview |
| `RepoSuggestionCard` | `src/components/scout/repo-suggestion-card.tsx` | Scout chat | Green border, save/star buttons, relevance score |
| Inline JSX in trending-client | `src/app/(dashboard)/trending/trending-client.tsx` | Trending page | Orange border (forYou), cyan border (explore), inline card JSX |

**Viewer Components (3 implementations):**

| Component | Location | Type | Tabs |
|-----------|----------|------|------|
| `GitHubViewerPane` | `src/components/github-viewer/GitHubViewerPane.tsx` | Slide-in from right, full overlay | 7 tabs (README, Code, Issues, PRs, Commits, Management, About) |
| `RepoViewerPane` | `src/components/repos/repo-viewer-pane.tsx` | Slide-in from right | 2 tabs (Code, README) |
| `InlineGitHubViewer` | `src/components/projects/inline-github-viewer.tsx` | Inline panel (react-resizable-panels) | 6 tabs (README, Code, Issues, PRs, Commits, Management) |

**Where each viewer is currently used:**

| Page | Current Viewer | Card Component |
|------|---------------|----------------|
| Dashboard | GitHubViewerPane | RepoCard via RepoGrid |
| All Repos | GitHubViewerPane | RepoCard via RepoGrid |
| Collections | GitHubViewerPane | RepoCard via RepoGrid |
| Trending | GitHubViewerPane | Inline JSX (no shared component) |
| Projects (detail) | InlineGitHubViewer (split panel) | ProjectRepoCard |
| Scout | None (links to GitHub) | RepoSuggestionCard |
| /repos/[id] | None (full page RepoDetailPanel) | N/A |

### Target State

**Single card component:** `UnifiedRepoCard` (or refactored `RepoCard`) used everywhere.

**Single viewer:** `GitHubViewerPane` on every page, always defaulting to README tab.

**Prop shape:** All pages pass `RepoCardData` to both card and viewer.

### Recommended Approach

```
src/components/dashboard/repo-card.tsx     -- THE unified card (refactored)
src/components/dashboard/repo-grid.tsx     -- Grid layout wrapper (keep)
src/components/github-viewer/GitHubViewerPane.tsx -- THE unified viewer (keep as-is)
```

### Data Shape: RepoCardData

The existing `RepoCardData` interface is already the standard. It is used by dashboard, all-repos, collections, and trending (via `recommendationToRepoCardData` converter). Projects and scout use different shapes that will need adapter functions.

```typescript
// Already defined in src/components/dashboard/repo-card.tsx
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
  lastActivityAt: string | null;
  latestRelease: string | null;
  url: string;
  tags?: { id: string; name: string; color: string }[];
}
```

### Pages Requiring Conversion

**Scout page:** `RepoSuggestionCard` has a completely different data shape (`RepoSuggestion` with `why`, `relevanceScore`, `relevantFeatures`). Need an adapter to produce `RepoCardData` from the suggestion. The "Why This Repo" section and action buttons (Star, Compare, Save) are page-level concerns that should wrap the unified card, not be part of it. However, per locked decision, cards must be "fully identical" -- so scout cards should look identical to all other cards, with the AI recommendation context shown separately (e.g., above the card or as a wrapper).

**Trending page:** Already has `recommendationToRepoCardData()` converter function. The inline JSX for "forYou" and "explore" cards just needs to be replaced with the unified card component.

**Projects page:** `ProjectRepoCard` contains status badges, notes editor, and readme preview. Per locked decision (fully identical cards), these project-specific features should be shown as separate UI outside the card itself (or the card is wrapped with these extras).

### Anti-Patterns to Avoid
- **Prop sprawl on the unified card:** Do not add `showStatus`, `showNotes`, `showRelevanceScore` props. The card is identical everywhere -- page-specific context goes outside the card.
- **Conditional styling by page:** Do not check `window.location` or pass a `page` prop to vary card appearance.
- **Duplicating languageColors:** Currently duplicated in repo-card.tsx, repo-viewer-pane.tsx, and repo-suggestion-card.tsx. Extract to a shared constant.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| CSS custom properties | Custom theme object | Existing globals.css `:root` vars | Already defined, Tailwind v4 maps them via `@theme inline` |
| Neon glow effect | Manual box-shadow per component | `.neon-border` utility class in globals.css | Already exists, just needs the accent color updated |
| Slide-in animation | Custom animation logic | Existing GitHubViewerPane animation pattern | Already has proper requestAnimationFrame + body scroll lock |
| Data shape converters | Ad-hoc inline transforms | Named converter functions (already exists for trending) | `recommendationToRepoCardData()` pattern works well |

## Common Pitfalls

### Pitfall 1: Breaking Project Page Functionality
**What goes wrong:** Removing InlineGitHubViewer breaks the project detail page's split-panel view.
**Why it happens:** ProjectRepoCard and InlineGitHubViewer are deeply integrated -- click a card, it shows the inline viewer in a resizable panel.
**How to avoid:** Convert project detail page to use GitHubViewerPane slide-in BEFORE deleting InlineGitHubViewer. The split-panel (react-resizable-panels) for the viewer goes away entirely. ProjectRepoCard's click handler should open GitHubViewerPane instead.
**Warning signs:** `tsc --noEmit` errors mentioning PanelGroup, InlineGitHubViewer imports.

### Pitfall 2: Orphaned (viewer) Route Group Links
**What goes wrong:** Components inside GitHubViewerPane's sub-tabs (PullRequestsTab, viewer/breadcrumbs, etc.) contain `href` links to `/${owner}/${repo}/...` routes that route to the (viewer) route group. If the route group is deleted, these become dead links.
**Why it happens:** The (viewer) route group provides full-page views for PRs, issues, blob viewer, actions, etc. Several components inside GitHubViewerPane and the viewer components link to these routes.
**How to avoid:** The (viewer) route group should be KEPT. It is actively linked to from within GitHubViewerPane tabs (PullRequestsTab links to `/${owner}/${name}/pulls/new` and `/${owner}/${name}/pulls/${pr.number}`, breadcrumbs link to tree/blob paths). These are legitimate navigation targets for detailed views that exceed what the slide-in pane can show.
**Warning signs:** 404 pages when clicking PR detail links, issue detail links, or blob viewer links inside the GitHubViewerPane.

### Pitfall 3: Scout Card Conversion Losing Functionality
**What goes wrong:** RepoSuggestionCard has save-to-collection, star/unstar, add-to-project, and compare buttons. Replacing it with a plain RepoCard loses all of these.
**Why it happens:** These action buttons are embedded in the card component itself.
**How to avoid:** The scout page needs to wrap the unified card with its own action bar, or place the actions in a separate row. The "Why This Repo" header section should remain as a page-level wrapper above the card.

### Pitfall 4: RepoCard's Default Link Behavior
**What goes wrong:** The current RepoCard wraps everything in a `<Link href={/repos/${repo.id}}>`. If `onViewerOpen` is not passed, clicking navigates to a full-page detail view.
**Why it happens:** The Link is the card's root element. The `onViewerOpen` handler calls `e.preventDefault()` to suppress navigation.
**How to avoid:** After unification, the card should ALWAYS open the viewer pane. Remove the Link wrapper or always pass onViewerOpen. The `/repos/[id]` route becomes a fallback only if someone bookmarks it directly.

### Pitfall 5: Trending Card Data Shape Mismatch
**What goes wrong:** Trending repos don't have an `id` field (they have `githubId`), and may not exist in the local database yet.
**Why it happens:** Trending repos are fetched from GitHub's trending API, not the user's saved repos.
**How to avoid:** The existing `recommendationToRepoCardData()` already handles this by using `github:${fullName}` as the id. Verify this synthetic ID works with GitHubViewerPane's `/api/repos/${repoId}/github-info` endpoint, or handle the 404 gracefully.

### Pitfall 6: Duplicate Utility Functions
**What goes wrong:** `formatCount()`, `formatTimeAgo()`, and `languageColors` are duplicated across 4+ files.
**Why it happens:** Each card/pane was built independently.
**How to avoid:** Extract shared utilities to a common module during the card unification step.

## Discretion Recommendations

### Content Swap vs Close-and-Reopen
**Recommendation: Instant content swap.** GitHubViewerPane already resets state when `repo.id` changes (line 132: `useEffect(() => { setSelectedFile(null); setTreeInitialPath(undefined); }, [repo.id])`). The smoothest UX is to update the `selectedRepo` state variable directly, causing the pane to re-render with new content without any close/open animation flicker. The pane stays open, content swaps. This is already how it works on the dashboard page -- changing `selectedRepo` does not trigger close/reopen.

### (viewer) Route Group
**Recommendation: KEEP the (viewer) route group.** Critical evidence:
1. `PullRequestsTab.tsx` links to `/${owner}/${name}/pulls/new` and `/${owner}/${name}/pulls/${pr.number}` -- these are (viewer) routes
2. `viewer/breadcrumbs.tsx` links to `/${owner}/${repo}/tree/${branch}` -- viewer route
3. `viewer/file-header.tsx` links to `/${owner}/${repo}/commits` -- viewer route
4. `actions/run-list.tsx`, `run-detail.tsx`, `workflow-list.tsx` all link to viewer routes
5. The blob viewer at `/(viewer)/[owner]/[repo]/blob/[[...path]]` is actively used for viewing file content in a full-page context

Removing these would break navigation from within the GitHubViewerPane itself. The (viewer) routes are NOT "dead viewer code" -- they are full-page detail views that complement the slide-in pane.

### Neon Accent Color
**Recommendation: Use `#00f0ff` (neon-cyan) as the single card border accent.** Rationale:
1. It is already defined as `--neon-cyan` in globals.css with a glow variant `--glow-cyan`
2. The `.neon-border` utility already uses cyan for hover (`--border-hover: rgba(0, 240, 255, 0.5)`)
3. Cyan is the most "synthwave" color in the palette -- it evokes the classic neon grid aesthetic
4. It contrasts well against the dark `#16162a` card background
5. The existing RepoCard already uses cyan for hover state, making migration minimal

**Card border style:**
- Default: `border-[#00f0ff]/20` (subtle cyan border at rest)
- Hover: `border-[#00f0ff]/50 shadow-[0_0_15px_rgba(0,240,255,0.15)]` (intensified glow, no translateY)

## Code Examples

### Unified Card Neon Border Pattern
```css
/* In globals.css -- extend the existing .neon-border or add .neon-card */
.neon-card {
  border: 1px solid rgba(0, 240, 255, 0.2);
  border-radius: 0.75rem;
  transition: border-color 0.3s ease, box-shadow 0.3s ease;
}
.neon-card:hover {
  border-color: rgba(0, 240, 255, 0.5);
  box-shadow: 0 0 15px rgba(0, 240, 255, 0.15), 0 0 30px rgba(0, 240, 255, 0.05);
}
```

### Data Adapter for Project Repos
```typescript
// Convert ProjectRepoData to RepoCardData
function projectRepoToCardData(pr: ProjectRepoData): RepoCardData {
  return {
    id: pr.repo.id,
    name: pr.repo.name,
    owner: pr.repo.owner,
    fullName: pr.repo.fullName,
    description: pr.repo.description,
    language: pr.repo.language,
    stargazersCount: pr.repo.stargazersCount,
    forksCount: 0, // not available in ProjectRepoData
    source: "manual",
    lastActivityAt: null,
    latestRelease: null,
    url: pr.repo.url,
    tags: [],
  };
}
```

### Data Adapter for Scout Suggestions
```typescript
// Convert RepoSuggestion to RepoCardData
function suggestionToCardData(s: RepoSuggestion): RepoCardData {
  return {
    id: `github:${s.repo.fullName}`,
    name: s.repo.name,
    owner: s.repo.owner,
    fullName: s.repo.fullName,
    description: s.repo.description,
    language: s.repo.language,
    stargazersCount: s.repo.stargazersCount,
    forksCount: s.repo.forksCount,
    source: "manual",
    lastActivityAt: null,
    latestRelease: null,
    url: s.repo.url,
    tags: [],
  };
}
```

### Shared Language Colors Module
```typescript
// src/lib/language-colors.ts
export const languageColors: Record<string, string> = {
  TypeScript: "#3178c6",
  JavaScript: "#f1e05a",
  Python: "#3572A5",
  Rust: "#dea584",
  Go: "#00ADD8",
  Java: "#b07219",
  "C++": "#f34b7d",
  C: "#555555",
  Ruby: "#701516",
  Swift: "#F05138",
  Kotlin: "#A97BFF",
  PHP: "#4F5D95",
  Shell: "#89e051",
  Dart: "#00B4AB",
  Lua: "#000080",
  Zig: "#ec915c",
  Elixir: "#6e4a7e",
  Haskell: "#5e5086",
  Scala: "#c22d40",
  Vue: "#41b883",
  CSS: "#563d7c",
  HTML: "#e34c26",
};
```

## Files to Delete (Dead Code Analysis)

| File | Reason | Dependencies to Check |
|------|--------|-----------------------|
| `src/components/repos/repo-viewer-pane.tsx` | RepoViewerPane -- not imported anywhere currently | Already orphaned (zero imports found outside its own file) |
| `src/components/repos/file-tree.tsx` | Only used by RepoViewerPane | Verify no other imports |
| `src/components/repos/readme-viewer.tsx` | Only used by RepoViewerPane | Verify no other imports |
| `src/components/repos/repo-actions.tsx` | Only used by RepoViewerPane | Verify no other imports |
| `src/components/projects/inline-github-viewer.tsx` | After projects page switches to GitHubViewerPane | Used by project-detail-client.tsx |
| `src/components/projects/readme-preview.tsx` | Used only by ProjectRepoCard | Verify after card unification |
| `src/components/projects/project-repo-card.tsx` | Replaced by unified card | Used by project-detail-client.tsx |
| `src/components/scout/repo-suggestion-card.tsx` | Replaced by unified card + wrapper | Used by scout-chat.tsx |
| GitHubViewerPane.tsx.tmp.* files (4 files) | Temp files from prior editing | Safe to delete immediately |

**Files to KEEP:**
- `src/components/repos/repo-detail-panel.tsx` -- used by `/repos/[id]` full-page view (different purpose)
- `src/components/repos/repo-thumbnail.tsx` -- used by RepoCard for dynamic backgrounds
- `src/components/repos/clone-dropdown.tsx` -- may be shared
- All files in `src/components/github-viewer/` -- these are the tabs of the unified viewer
- All files in `src/app/(viewer)/` -- full-page viewer routes still needed (see discretion analysis)

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Per-component hardcoded colors | CSS custom properties in `:root` | Already partially done | Extend to card borders |
| Multiple viewer pane implementations | Single GitHubViewerPane | This phase | Delete redundant viewers |
| Per-page card components | Unified RepoCard | This phase | Single source of truth |

## Open Questions

1. **RepoThumbnail background on unified cards**
   - What we know: Dashboard RepoCard uses `<RepoThumbnail>` which renders a blurred README preview as the card background. Other cards don't have this.
   - What's unclear: Should the unified card keep the RepoThumbnail feature? It adds visual richness but may be inconsistent if some repos have no README thumbnail cached.
   - Recommendation: Keep RepoThumbnail -- it gracefully degrades (just shows nothing if no thumbnail), and it differentiates the cards visually.

2. **Project page SortableRepoCard wrapper**
   - What we know: SortableRepoCard is a dnd-kit wrapper used for drag-to-reorder. It wraps whatever card component is inside.
   - What's unclear: Can it wrap the unified RepoCard without issues?
   - Recommendation: Yes -- SortableRepoCard is a pure wrapper (`<div ref={setNodeRef} style={style}>`) that just adds drag handles. It will work with any child component.

3. **Project-specific metadata (status, notes)**
   - What we know: ProjectRepoCard shows status badges (evaluating, using, archived) and editable notes. The unified card must NOT have these per locked decision.
   - Recommendation: Show status badge and notes as separate rows ABOVE or BELOW the unified card in the project detail page grid. The card itself stays identical.

## Sources

### Primary (HIGH confidence)
- Direct codebase analysis of all card components, viewer panes, and page integrations
- `src/app/globals.css` -- existing CSS custom properties and theme tokens
- `package.json` -- dependency versions (Tailwind v4, Next.js 16, React 19)
- grep analysis of all imports and cross-references

### Secondary (MEDIUM confidence)
- Tailwind CSS v4 `@theme inline` behavior -- verified from globals.css usage

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH -- no new dependencies, all existing
- Architecture: HIGH -- direct codebase analysis, clear component inventory
- Pitfalls: HIGH -- verified through import/reference analysis
- Discretion recommendations: HIGH -- evidence-based from actual code links and patterns

**Research date:** 2026-03-22
**Valid until:** 2026-04-22 (stable -- internal refactoring, no external dependencies changing)
