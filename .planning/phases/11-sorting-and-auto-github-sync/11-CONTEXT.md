# Phase 11: Sorting and Auto GitHub Sync - Context

**Gathered:** 2026-03-24
**Status:** Ready for planning

<domain>
## Phase Boundary

Two features: (1) sorting controls for repo lists across all repo-listing pages, and (2) automatic GitHub data sync on dashboard load with configurable staleness threshold, last-synced tracking, and a manual re-sync button.

</domain>

<decisions>
## Implementation Decisions

### Sort Controls UX
- Dropdown menu pattern ("Sort: A-Z" with chevron, opens list of options)
- Placement: Claude's discretion based on existing layout
- Sort preference persisted in localStorage across sessions
- Sort dropdown appears on ALL repo list pages (dashboard, all repos, trending, scout, projects)

### Sort Criteria
- Options: Name (A-Z), Name (Z-A), Stars (high-to-low), Forks (high-to-low), Activity (most recent first)
- "Activity" = last pushed date (pushedAt field from GitHub)
- Stars and Forks are high-to-low only (no reverse direction option)
- Activity is newest-first only
- Default sort when no preference saved: A-Z (alphabetical)

### Auto-Sync Behavior
- Auto-sync triggers on dashboard load only (not other pages)
- Checks if data is older than user-configured threshold (default: 1 day)
- During sync: show stale data immediately with a "Syncing..." indicator, update in place when complete
- On sync failure: show toast notification ("Sync failed, showing cached data")
- Scope: all repos in the vault (starred, forked, owned, and trending)

### Sync Settings & Display
- Last-synced timestamp displayed as relative time ("2 hours ago", "3 days ago")
- Placement of last-synced time and re-sync button: Claude's discretion
- Sync interval configured via preset dropdown on Settings page: 1 hour, 6 hours, 1 day (default), 3 days, 7 days, Never
- Sync interval setting stored in database (user settings), not localStorage

### Claude's Discretion
- Exact placement of sort dropdown in the search/filter row
- Exact placement of last-synced time and re-sync button on dashboard
- Loading indicator style during sync
- Error toast duration and styling

</decisions>

<specifics>
## Specific Ideas

- Sort dropdown should follow the mockup pattern: `[Sort: A-Z v]` with checkmark on active option
- "Never" option in sync interval presets allows users to disable auto-sync entirely
- Last-synced date and time should also be displayed below the re-sync button

</specifics>

<deferred>
## Deferred Ideas

None -- discussion stayed within phase scope

</deferred>

---

*Phase: 11-sorting-and-auto-github-sync*
*Context gathered: 2026-03-24*
