# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-03-22)

**Core value:** Users can find any repo they've saved instantly, organized by purpose and tech, with context they added themselves
**Current focus:** Phase 15 - Missing GitHub Viewer Tabs, User Vault, AI Improvements, and Issue/PR Slideout

## Current Position

Phase: 15 (Missing GitHub Viewer Tabs, User Vault, AI Improvements, and Issue/PR Slideout)
Plan: 10 of 10 in current phase
Status: In Progress
Last activity: 2026-03-25 -- Security dashboard with cross-repo overview

Progress: [█████████-] 9/10 plans (Phase 15)

## Performance Metrics

**Velocity:**
- Total plans completed: 22
- Average duration: 4.9min
- Total execution time: 1.9 hours

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| 07-infrastructure-fixes | 2 | 7min | 3.5min |
| 08-in-pane-file-viewer | 3 | 15min | 5.0min |
| 09-viewer-consistency-and-card-styling | 2 | 11min | 5.5min |
| 10-thegridcn-ui-refactor-and-theming | 5 | 30min | 6.0min |
| 11-sorting-and-auto-github-sync | 4 | 18min | 4.5min |
| 12-configurable-glow-intensity | 2 | 11min | 5.5min |
| 13-robust-documentation | 3 | 16min | 5.3min |

| 14-login-screen-refactor | 3 | 17min | 5.7min |
| 15-missing-github-viewer-tabs | 7 | 31min | 4.4min |

**Recent Trend:**
- Last 5 plans: 15-02 (6min), 15-03 (5min), 15-05 (7min), 15-06 (7min), 15-07 (6min)
- Trend: stable

*Updated after each plan completion*
| Phase 15 P01 | 7min | 2 tasks | 3 files |
| Phase 15 P03 | 5min | 2 tasks | 4 files |
| Phase 15 P05 | 7min | 2 tasks | 5 files |
| Phase 15 P04 | 7min | 2 tasks | 6 files |
| Phase 15 P06 | 7min | 2 tasks | 4 files |
| Phase 15 P08 | 8min | 2 tasks | 6 files |
| Phase 15 P09 | 8min | 2 tasks | 4 files |
| Phase 15 P07 | 6min | 2 tasks | 9 files |

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.
Recent decisions affecting current work:

- [v1.1 Roadmap]: Client-side Shiki in useFileContent hook (not server-side route) for Phase 8; promote to server-side if cold-start latency is observed
- [v1.1 Roadmap]: FileContentPanel is read-only Shiki only; Monaco stays strictly in /(viewer) route group
- [v1.1 Roadmap]: Share card tokens across pages, not card components (cards have different contexts)
- [07-01]: globalForShiki pattern matching prisma.ts for HMR-safe singleton consistency
- [07-01]: Exported SHIKI_THEME and SHIKI_COLOR_REPLACEMENTS constants for all callers
- [07-02]: Warning banner is informational only (no retry button) per user decision
- [07-02]: Error classification pattern: rate limit, repo not found, network error, generic fallback
- [08-01]: queryKey changed from 'blob' to 'file-content' to avoid cache collisions
- [08-01]: 2000-line truncation before Shiki highlighting for performance
- [08-01]: Shiki fallback chain: language -> plaintext -> escaped HTML
- [08-02]: Reuse CodeView as-is for text rendering (no modifications needed)
- [08-02]: Self-contained fadeIn keyframes via inline style tag (no global CSS changes)
- [08-03]: initialPath resets expandedDirs rather than merging booleans into FileItem[] state
- [08-03]: onFileSelect optional with window.open fallback for backward compatibility
- [08-03]: Back navigation computes parent dir from file path for treeInitialPath restoration
- [09-01]: RepoCard uses div+onClick instead of Link wrapper -- onViewerOpen is the sole click handler
- [09-01]: Page-specific metadata rendered as wrappers outside unified card, not as card props
- [09-01]: neon-card styling uses Tailwind utility classes (not custom CSS class) for border/glow -- .neon-card CSS class didn't render in Tailwind v4
- [09-01]: RepoCard accepts className prop for compound layouts (trending/scout/projects) where wrapper owns border
- [09-02]: ProjectRepoData type moved to card-adapters.ts (source file deleted)
- [09-02]: All languageColors imports use shared src/lib/language-colors.ts (no inline duplicates)
- [10-01]: TheGridCN components in src/components/ui/ (moved from default src/components/ install path)
- [10-01]: Theme persistence via localStorage key 'thegridcn-theme'
- [10-01]: All 6 themes use oklch() color space for perceptual uniformity
- [10-01]: Kept Geist fonts (overriding TheGridCN's Orbitron/Rajdhani)
- [10-01]: neon-card uses relative color syntax from --primary variable for theme-aware glow
- [10-02]: No code changes needed -- sidebar already built with TheGridCN primitives in initial commit
- [10-03]: Sheet always-open pattern for mount/unmount callers (open=true, onOpenChange for dismiss)
- [10-03]: Collection color presets kept as hex (stored in DB, used in inline styles downstream)
- [10-03]: SheetTitle sr-only for accessibility without visual header duplication
- [10-04]: Code editor Monaco theme preserved as syntax highlighting (not UI chrome)
- [10-04]: Tag/collection color presets kept as hex -- stored in DB with dynamic opacity suffixes
- [10-04]: Data colors (DB-stored) remain hex; UI chrome colors use CSS variable tokens
- [10-04]: label-badge contrast text uses var(--background)/var(--foreground) for theme adaptability
- [10-05]: My Repos chip placed as leftmost element in search row (before search bar) for maximum visibility
- [10-05]: My Repos uses source=own filter via same FilterChip system as starred/forked
- [10-05]: Card glow uses --glow-muted at rest, --glow on hover for two-tier visual hierarchy
- [11-01]: SortDropdown placed next to SearchBar (not in header) for proximity to content
- [11-01]: sortedRepos as separate useMemo after filteredRepos to keep filter and sort concerns decoupled
- [11-02]: Projects page default sort (A-Z) preserves drag-and-drop sortOrder; non-default sorts override visual order
- [11-02]: Scout page sortSuggestions helper sorts RepoSuggestion[] directly by repo fields (avoids RepoCardData conversion)
- [11-02]: Scout SortDropdown only visible when messages contain repo results
- [11-03]: UserSettings uses upsert pattern -- GET returns defaults if no record exists
- [11-03]: Native select styled with Tailwind for sync interval (no shadcn Select needed)
- [11-03]: ToastProvider wraps children div inside SidebarInset for global toast access
- [11-04]: isSyncing excluded from localStorage via Zustand partialize (runtime-only state)
- [11-04]: router.refresh() replaces window.location.reload() for smoother data refresh
- [11-04]: Auto-sync uses sequential import calls matching ImportButton order
- [12-01]: GlowProvider follows ThemeProvider pattern exactly for consistency
- [12-01]: data-glow medium level matches existing --glow values for seamless default
- [12-01]: Fire-and-forget DB sync on glow change (no await, no error handling)
- [12-02]: GlowSelector placed below ThemeSwitcher in sidebar footer for visual grouping
- [12-02]: Active button uses CSS variable glow border (var(--glow-color)) for theme-aware highlight
- [12-02]: Compact 10px text buttons to fit sidebar width without overflow
- [13-01]: Dropped GITHUB_TOKEN from README config (codebase uses OAuth, not PAT)
- [13-01]: Screenshot paths follow public/screenshots/{feature}.png convention
- [13-02]: Help content is separate source from README.md (skip install/contributing/license)
- [13-02]: Plain div with overflow-y-auto for content area (not ScrollArea) for IntersectionObserver compatibility
- [13-02]: TooltipProvider wraps only help button (sidebar has its own provider)
- [13-02]: react-markdown with remarkGfm for help content rendering (no new deps)
- [14-01]: Particle color parsed via offscreen canvas for CSS-to-RGB conversion (handles oklch/hsl/hex)
- [14-01]: Mouse repulsion (not attraction) for particle interaction -- standard cyberpunk data-stream feel
- [14-01]: Self-contained inline style tags for keyframes in each login effect component
- [14-01]: Grid cell size 60px (plan spec) over research 80px suggestion for denser grid
- [14-02]: LoginButton uses filled primary bg (not outlined) for stronger CTA on dark card
- [14-02]: LoginButton accepts loading prop with CSS spinner for OAuth redirect state
- [14-02]: Theme picker dots at size-5 (larger than sidebar size-4) for standalone visibility
- [14-02]: Name flash uses opacity transition with 1.5s timeout and useRef cleanup
- [14-03]: Entrance animation uses inline style tag with staggered animation-delay (self-contained, matching phase 08 pattern)
- [14-03]: prefers-reduced-motion fully bypasses all login entrance animations
- [14-03]: Auth middleware updated to exclude static asset extensions from redirect matcher
- [15-02]: Issues API used for general PR comments (GitHub treats PR comments as issue comments)
- [15-02]: Tab-based layout (conversation/files/checks/review) for PR detail sections
- [15-02]: Content replacement pattern (selectedPR state) for inline detail views in tabs
- [Phase 15]: Reused existing hooks in use-issues.ts instead of creating duplicate use-issue-detail.ts
- [Phase 15]: Scrollable tab bar uses ResizeObserver + gradient fade overlays for scroll indicators
- [15-03]: Cyberpunk diff CSS reused from PR diff viewer (commit-diff mirrors cyberpunk-diff class)
- [15-03]: Unified view only for commit diffs (no split toggle) -- 860px sheet is narrow
- [15-03]: Content replacement pattern (selectedCommit state) for inline commit detail view
- [15-05]: GraphQL proxy pattern for Projects v2 (no REST API available)
- [15-05]: SBOM export via dependencyGraph.exportSbom for dependency analysis (SPDX format)
- [15-05]: Cross-reference Dependabot vulnerable packages against SBOM dependency list
- [15-04]: Self-contained ActionsTab instead of wrapping existing Link-based action components
- [15-04]: Wiki API tries master then main branch for .wiki repo tree
- [15-04]: Cancel workflow run added as new action in existing runs POST route
- [15-04]: Reused existing hooks and RunStatusBadge from actions infrastructure
- [15-08]: personalScore weighted: language overlap (3pts), topic overlap (3pts), community (2pts), recency (2pts)
- [15-08]: Refinements injected into AI prompt as context text, not structured API parameters
- [15-08]: REFINEMENT_PRESETS hardcoded for common category chips (Less frontend, More backend, etc.)
- [15-08]: Cache bypass via ?refresh=true deletes cache key before fetching
- [15-06]: Inline SVG charts (no charting library) for contributor sparklines, commit activity, code frequency
- [15-06]: 202 polling uses setTimeout chain matching existing tab pattern (no React Query)
- [15-06]: AgentsTab scans repo tree for copilot config via existing tree API
- [15-06]: Educational empty state for AgentsTab with Copilot/Agents setup links
- [15-09]: Batch security API calls in groups of 5 with 500ms delay for rate limit safety
- [15-09]: Inline SVG severity bar (no charting library) matching phase 15-06 pattern
- [15-09]: Sortable table with color-coded severity cells using oklch severity colors
- [15-07]: Contribution graph renders last 16 weeks as inline SVG with 10x10px cells
- [15-07]: Auto-suggestions derived from vault repo owners (not contributors) for API efficiency
- [15-07]: UserProfilePanel creates minimal RepoCardData for pinned repo clicks (viewer fetches full data)

### Pending Todos

None yet.

### Roadmap Evolution

- Phase 10 added: TheGridCN UI Refactor and Theming
- Phase 11 added: Sorting and Auto GitHub Sync
- Phase 12 added: Configurable glow intensity for UI components with settings page control
- Phase 13 added: Robust Documentation
- Phase 14 added: Login Screen Refactor
- Phase 15 added: Missing GitHub Viewer Tabs, User Vault, AI Improvements, and Issue/PR Slideout

### Blockers/Concerns

- [Research]: InlineGitHubViewer is a separate 6-tab implementation from GitHubViewerPane (7 tabs) -- both must be updated in sync for Phase 8
- [Research]: Five call sites for FileTreeBrowser must all receive new props -- run `tsc --noEmit` after every prop change

## Session Continuity


Last session: 2026-03-25
Stopped at: Completed 15-09-PLAN.md
Resume file: None
