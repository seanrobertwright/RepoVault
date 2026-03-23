# Phase 9: Viewer Consistency and Card Styling - Context

**Gathered:** 2026-03-22
**Status:** Ready for planning

<domain>
## Phase Boundary

Every repo card on every page opens the slide-in GitHubViewerPane, dead viewer code (RepoViewerPane and any orphaned routes/utilities) is removed, and card styling uses shared visual tokens with a single neon accent color. No new capabilities are added — this is a unification and cleanup phase.

</domain>

<decisions>
## Implementation Decisions

### Card Visual Tokens
- Fully identical cards across all pages (dashboard, trending, projects, scout, all-repos) — no contextual extras or page-specific variations
- Neon-bordered cards with subtle glow, consistent with synthwave-84/cyberpunk theme
- Single accent color for all card borders everywhere (no page-specific accent colors)
- Hover state: glow intensifies (brighter/wider border glow) — no lift or translateY effects

### Viewer Pane Behavior
- Always show all 7 tabs (Code, README, Issues, PRs, Commits, etc.) regardless of which page opened the pane
- Default active tab: README on every card click
- Always slide in from the right side on every page
- 100% identical behavior everywhere: same animation timing, same pane width, same default tab

### Dead Code Removal
- Delete RepoViewerPane and all its imports
- Also remove any full-page viewer routes that become unreachable after the switch to slide-in pane
- Remove InlineGitHubViewer if analysis shows it's unused after unification
- Aggressive orphan cleanup: remove types, hooks, and utilities that only served deleted components
- Run `tsc --noEmit` after each removal step to catch breakage early

### Transition Handling
- Clean swap to GitHubViewerPane — no backwards compatibility shims or gradual migration
- Standardize props: every page must pass the same prop shape to GitHubViewerPane
- Card click behavior is 100% uniform across all pages

### Claude's Discretion
- Whether to swap content instantly or close-and-reopen when clicking a different card while pane is open (pick the smoothest UX)
- Whether to keep or remove the /(viewer) route group (blob viewer at /[owner]/[repo]/blob/...) — decide based on whether it's linked to externally or needed for direct URL access
- Specific neon accent color choice (should complement synthwave-84 theme)

</decisions>

<specifics>
## Specific Ideas

- Neon glow on card borders should match the synthwave-84 cyberpunk aesthetic used throughout the app
- Cards should feel like a unified design system element, not individually styled per page
- Hover glow intensification should be subtle but clear — interaction feedback without being flashy

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 09-viewer-consistency-and-card-styling*
*Context gathered: 2026-03-22*
