---
status: testing
phase: 15-missing-github-viewer-tabs-user-vault-ai-improvements-and-issue-pr-slideout
source: [15-01-SUMMARY.md, 15-02-SUMMARY.md, 15-03-SUMMARY.md, 15-04-SUMMARY.md, 15-05-SUMMARY.md, 15-06-SUMMARY.md, 15-07-SUMMARY.md, 15-08-SUMMARY.md, 15-09-SUMMARY.md]
started: 2026-03-25T21:00:00Z
updated: 2026-03-25T21:00:00Z
---

## Current Test
<!-- OVERWRITE each test - shows where we are -->

number: 1
name: Scrollable Tab Bar with Arrow Navigation
expected: |
  Open any repo in the viewer pane. You should see 13 tabs (Code, Issues, PRs, Commits, Wiki, Actions, Projects, Security, Insights, Agents, Releases, Discussions, Files). Left/right arrow buttons appear at the edges. Clicking the arrows scrolls through tabs that don't fit.
awaiting: user response

## Tests

### 1. Scrollable Tab Bar with Arrow Navigation
expected: Open any repo in the viewer pane. You should see 13 tabs. Left/right arrow buttons appear at the edges and clicking them scrolls through tabs that overflow.
result: [pending]

### 2. Inline Issue Detail View
expected: Click the Issues tab, then click any issue. The issue list is replaced by inline detail showing title, status badge, markdown body, labels, and comments. A "Back to issues" button returns to the list.
result: [pending]

### 3. Issue Interaction (Comment, Close/Reopen, Labels)
expected: On an issue detail, you can post a new comment, close or reopen the issue, and add/remove labels -- all inline without leaving the viewer pane.
result: [pending]

### 4. Inline PR Detail View
expected: Click the PRs tab, then click any PR. The list is replaced by inline detail with tabbed sections: Conversation (timeline + comment form), Files (diff viewer), Checks, and Review.
result: [pending]

### 5. Inline Commit Detail with Colored Diffs
expected: Click the Commits tab, then click any commit. Shows inline detail with file-by-file diffs. Added lines have green background, deleted lines have red background. Files are collapsible. File pills at top scroll to corresponding diff.
result: [pending]

### 6. Wiki Tab
expected: Click the Wiki tab on a repo that has a wiki. Shows a page list sidebar on the left and rendered markdown content on the right. Clicking a page in the sidebar loads that page. (If repo has no wiki, shows an appropriate empty state.)
result: [pending]

### 7. Actions Tab with Drill-Down
expected: Click the Actions tab. Shows a list of workflow runs with status badges. Clicking a run shows run detail with jobs. Clicking a job shows logs. A workflow filter bar narrows runs by workflow. Cancel/re-run buttons are available on run detail.
result: [pending]

### 8. Projects Tab (GraphQL)
expected: Click the Projects tab. Shows Projects v2 boards with items grouped by status. (If repo has no projects or token lacks scope, shows appropriate message.)
result: [pending]

### 9. Security Tab (In-Viewer)
expected: Click the Security tab on a repo. Shows collapsible sections for Dependabot alerts (with severity colors), code scanning results, and dependency analysis. Handles permission errors gracefully.
result: [pending]

### 10. Insights Tab with Charts
expected: Click the Insights tab. Shows contributor rankings with sparklines, commit activity bar chart, code frequency area chart, and language breakdown bar. Charts render as inline SVGs (no blank spaces).
result: [pending]

### 11. Agents Tab
expected: Click the Agents tab. If the repo has Copilot config files or agent workflows, shows detected configurations. If not, shows educational empty state with setup links.
result: [pending]

### 12. User Vault - Search and Follow
expected: Navigate to User Vault (sidebar link). A search bar lets you search for GitHub users. Results appear with follow buttons. Clicking follow adds the user. The followed users section shows profile panels with avatar, bio, and contribution heatmap.
result: [pending]

### 13. User Vault - Profile Panel Interaction
expected: On a followed user's profile panel, pinned repos are listed. Clicking a pinned repo opens the standard GitHubViewerPane slideout. An unfollow button removes the user from the vault.
result: [pending]

### 14. Follow Button in Viewer and Detail Views
expected: When viewing a repo in the slideout pane, a follow button appears in the header area. On issue and PR detail views, a follow button appears next to the author name.
result: [pending]

### 15. Trending Personalization
expected: Navigate to Trending. Repos show whyTrending context tags (e.g., "Trending in TypeScript", "Matches your vault"). A Personalized/All toggle switches sort order. An on-demand refresh button fetches fresh data with a visible timestamp.
result: [pending]

### 16. AI Scout Refinement Chips
expected: Navigate to AI Scout chat. Suggestions show refinement chips like "More like this". Category chips (Less frontend, More backend, More ML, etc.) are available. Clicking chips adds them to an active refinements bar above messages. Chips are removable with a clear-all option.
result: [pending]

### 17. Security Dashboard (Sidebar)
expected: Click Security in the sidebar. A standalone dashboard scans all vault repos with a progressive loading indicator (X of Y scanned). Shows summary cards by severity, a severity distribution chart, a sortable per-repo table, and top critical alerts.
result: [pending]

### 18. Settings Persistence (Trending Count and Scout Min Repos)
expected: Navigate to Settings. There should be controls for Trending Repo Count (5/10/15/20/30+) and Scout Min Repos (3/5/10/15/20). Changing these values persists across page reloads and affects the respective pages.
result: [pending]

## Summary

total: 18
passed: 0
issues: 0
pending: 18
skipped: 0

## Gaps

[none yet]
