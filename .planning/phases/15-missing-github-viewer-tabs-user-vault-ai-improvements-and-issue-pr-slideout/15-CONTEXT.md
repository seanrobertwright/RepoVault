# Phase 15: Missing GitHub Viewer Tabs, User Vault, AI Improvements, and Issue/PR Slideout - Context

**Gathered:** 2026-03-25
**Status:** Ready for planning

<domain>
## Phase Boundary

Add missing GitHub viewer tabs (Wiki, Actions, Projects, Security, Insights, Agents), create a User Vault for following/browsing GitHub users, improve Trending and AI Scout intelligence, add inline Issue/PR/Commit detail views in the slideout sheet, and integrate security analysis (including Trustfall). Also fix repo viewer gaps: commits currently open GitHub (should be inline), no Wiki tab, and Management/Settings links to GitHub.

</domain>

<decisions>
## Implementation Decisions

### Viewer Tab Scope
- All missing tabs (Wiki, Actions, Projects, Security, Insights, Agents) render content in-app — no link-out stubs
- Full GitHub parity where possible — not summarized overviews
- Wiki tab: full page render with markdown styling, sidebar page list for navigation between pages
- Actions tab: view workflow runs AND allow re-run and cancel actions from within the app
- Commits tab: currently links to GitHub — must render inline with full diff view
- Management/Repo Settings: continue linking to GitHub (no in-app settings modification)

### User Vault Design
- Discovery: search GitHub users by name/username + auto-suggest users from repos already in vault (contributors, org members)
- Layout: profile panels — larger cards showing recent activity, pinned repos, contribution graph preview
- Navigation: sub-section within Dashboard (not a separate sidebar item) — "Following" or "Users" section
- User repos: clicking a user's repo opens the standard GitHubViewerPane slideout sheet — consistent with all other pages
- User repos listed within their profile panel

### Issue/PR/Commit Inline Views
- Clicking a specific Issue or PR replaces the tab content (back button returns to list) — same pattern as Code tab file viewer
- Full comment thread rendered inline with author avatars, timestamps, and markdown
- Full interaction: users can comment, close issues, approve/merge PRs, add labels from within the app
- Commits: full diff view with syntax highlighting, file-by-file changes, additions/deletions — like GitHub's commit page
- All detail views use the existing slideout sheet — no separate views or sidebar disappearing

### AI Improvements
- Trending: improve across all three axes — relevance (personalization), freshness (more frequent data), and presentation (better UI for discovery)
- Trending data: on-demand refresh when user visits or clicks refresh — no background polling
- AI Scout: better recommendations (deeper analysis of user's repos/stars), conversational refinement ("more like this", "less frontend"), and new discovery signals (commit activity, community health, dependency graphs)

### Security
- Per-repo Security tab in viewer: Dependabot alerts, code scanning results, and Trustfall analysis
- Cross-repo Security dashboard: standalone sidebar page showing security overview across all vault repos
- Research Trustfall integration for supply chain security analysis

</decisions>

<specifics>
## Specific Ideas

- Issues/PRs/Commits should appear inline in the slideout sheet — the sidebar should NOT disappear when viewing detail
- The detail view pattern should match the Code tab's file viewer: replace content within the tab, breadcrumb/back to return
- User Vault should feel like a "following" feed within the Dashboard
- Trending needs to feel live and relevant — not stale static data
- AI Scout conversational refinement: "more like this" / "less of that" style interaction

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 15-missing-github-viewer-tabs-user-vault-ai-improvements-and-issue-pr-slideout*
*Context gathered: 2026-03-25*
