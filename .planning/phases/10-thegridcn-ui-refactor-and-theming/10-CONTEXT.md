# Phase 10: TheGridCN UI Refactor and Theming - Context

**Gathered:** 2026-03-23
**Status:** Ready for planning

<domain>
## Phase Boundary

Full-app reskin using TheGridCN (ShadCN-based) component library. Replace existing UI components with TheGridCN equivalents, add multi-color theme switching, upgrade the sidebar and viewer pane, and add a "My Repos" ownership filter to the dashboard. Existing page structure and functionality are preserved. Code-view Shiki synthwave-84 theme stays as-is.

Reference template: https://thegridcn.com/templates/dashboard

</domain>

<decisions>
## Implementation Decisions

### Theme System
- Ship all color themes TheGridCN offers — full palette available to users
- Default theme: TheGridCN's default (not the current cyberpunk/neon)
- Theme switcher: quick-access color dots in the sidebar AND full options in a settings area
- Theme persistence: Claude's discretion (localStorage vs database vs cookie)

### Navigation & Layout
- App already uses a sidebar — upgrade it to TheGridCN's sidebar component
- Sidebar must be collapsible to icon-only mode (expand on hover or click)
- Mobile: slide-out drawer (hamburger menu triggers sidebar from left)
- Keep existing page structure: dashboard, trending, projects, scout, all-repos

### Viewer Pane
- Replace current slide-in viewer with TheGridCN's Sheet/Drawer component
- Restyle internal viewer components (tabs, file tree, content) with TheGridCN tokens

### Component Migration
- Repo cards: Claude's discretion on full replacement vs restyle (evaluate based on current RepoCard complexity)
- Card glow effect: theme-aware — glow color follows the active theme's accent color (not fixed cyan)
- Form elements (inputs, buttons, dropdowns): Claude's discretion on migration scope (effort vs impact)
- All modals/dialogs: replace with TheGridCN Dialog/AlertDialog components — no exceptions
- Installation: use TheGridCN CLI/registry for component installation

### My Repos Filter
- "My Repos" = repos where the authenticated user is the GitHub owner
- The app auto-pulls owned repos from GitHub (researcher to verify if this data source already exists)
- Add "My Repos" as the leftmost filter chip using the existing dashboard filter pattern
- Default: "All" is active on dashboard load — user clicks "My Repos" to filter
- Empty state: "You don't own any repos yet." (no hide, no CTA to add repos)

### Claude's Discretion
- Theme persistence mechanism (localStorage, database, or cookie)
- Card migration strategy (full TheGridCN Card replacement vs restyle existing RepoCard)
- Form element migration scope (all pages vs main pages only)
- Exact sidebar collapse/expand behavior (hover vs click)
- Loading skeleton and error state styling

</decisions>

<specifics>
## Specific Ideas

- Card glow should change color with the theme — cyan for blue, green for green, etc. (theme-aware accent glow)
- Sidebar already exists in the app — this is an upgrade, not a new navigation pattern
- "My Repos" should be leftmost in the existing filter chip row on the dashboard
- The app automatically fetches user's GitHub repos — users don't manually add their own repos

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 10-thegridcn-ui-refactor-and-theming*
*Context gathered: 2026-03-23*
