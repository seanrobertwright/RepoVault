# Phase 1: Cleanup and Quick Wins - Context

**Gathered:** 2026-03-15
**Status:** Ready for planning

<domain>
## Phase Boundary

Remove dead terminal feature code, add clickable stat filters (starred/forked) and a language dropdown to the dashboard, and display a data freshness timestamp on the comparison table. No new features beyond what ROADMAP.md scopes.

</domain>

<decisions>
## Implementation Decisions

### Filter interaction
- Stats bar counts (starred, forked) are clickable toggle filters — click to activate, click again to clear
- Starred and forked filters are combinable (both can be active simultaneously)
- Language filter also combines with stat filters — all three can stack (e.g., starred + forked + Python)
- Active filter state shown via neon glow + underline treatment on the stat, consistent with cyberpunk theme

### Language dropdown
- Language dropdown lives inside the stats bar alongside stat counts — all filter controls in one row
- Dropdown populated with all languages present in user's repos, sorted by frequency (most common first)
- Fully combinable with starred/forked filters

### Data freshness label
- "Data as of" timestamp displayed above the comparison table, right-aligned
- Timestamp reflects when the GitHub API data was last fetched/cached (not page load time)
- Format: relative + absolute — e.g., "Data as of: 2 hours ago (Mar 15, 2026 2:30 PM)" — relative for quick glance, absolute for precision

### Terminal cleanup
- Full purge: remove terminal route, sidebar nav link, any Docker/terminal utility code, related API routes, and all imports/references
- /terminal URL redirects to dashboard (/) rather than 404 — friendlier for any stale bookmarks

### Claude's Discretion
- Exact neon glow/underline CSS treatment for active filters
- Language dropdown component choice (native select vs custom styled dropdown)
- Redirect implementation approach (Next.js middleware vs route-level redirect)
- Relative time library choice or custom implementation

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Requirements
- `.planning/REQUIREMENTS.md` — CLEAN-01, FILT-01, FILT-02, FILT-03, COMP-01 requirement definitions
- `.planning/ROADMAP.md` — Phase 1 success criteria (5 checkpoints)

### Codebase analysis
- `.planning/codebase/CONCERNS.md` — Known issues and cleanup targets
- `.planning/codebase/STRUCTURE.md` — Project structure and component organization
- `.planning/codebase/CONVENTIONS.md` — Coding patterns to follow

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `src/components/dashboard/stats-bar.tsx` (112 lines): StatsBarProps interface, renders stat counts — extend with click handlers and language dropdown
- `src/components/dashboard/filter-chips.tsx` (1.8KB): Existing filter chip UI — may inform active filter visual patterns
- `src/components/compare/comparison-table.tsx` (279 lines): ComparisonTableProps, renders comparison — add freshness label above
- `src/components/layout/sidebar.tsx` (6.4KB): Navigation sidebar — remove terminal link here

### Established Patterns
- Dashboard components live in `src/components/dashboard/`
- Compare components in `src/components/compare/`
- Layout components in `src/components/layout/`
- Cyberpunk/synthwave dark neon theme (Tailwind CSS)

### Integration Points
- `src/app/(dashboard)/terminal/page.tsx` — Terminal route to remove
- `src/components/layout/sidebar.tsx` — Terminal nav link to remove
- Stats bar click events need to propagate filter state to repo grid (`repo-grid.tsx`)
- Comparison table needs access to API fetch timestamp from data layer

</code_context>

<specifics>
## Specific Ideas

No specific requirements — open to standard approaches within the cyberpunk aesthetic.

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope.

</deferred>

---

*Phase: 01-cleanup-and-quick-wins*
*Context gathered: 2026-03-15*
