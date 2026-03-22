---
status: complete
phase: 03-embedded-github-views
source: 03-01-SUMMARY.md, 03-02-SUMMARY.md, 03-03-SUMMARY.md
started: 2026-03-22T11:00:00Z
updated: 2026-03-22T11:08:00Z
---

## Current Test

[testing complete]

## Tests

### 1. Tab Navigation in Viewer
expected: When you select a repo in the dashboard, the GitHub viewer pane shows 6 tabs: Readme, Code, Issues, PRs, Commits, and About. Clicking each tab switches the content area.
result: pass

### 2. Issues Tab with State Filter
expected: Clicking the Issues tab shows a list of issues. There is an Open/Closed toggle to filter by state. Each issue shows a colored dot badge (green for open, purple for closed), title, labels as colored chips, and issue number.
result: pass

### 3. Pull Requests Tab with State Badges
expected: Clicking the PRs tab shows pull requests. Each PR has a dot badge indicating state — green for open, purple for merged, red for closed. Branch names are displayed. There is a "+ New PR" link.
result: pass

### 4. Commits Tab
expected: Clicking the Commits tab shows a list of commits. Each commit displays a 7-character SHA, the first line of the commit message, author name, and a relative date (e.g., "3 days ago").
result: pass

### 5. Pagination (Load More)
expected: If a tab has more items than the initial page, a "Load more" button appears at the bottom. Clicking it loads additional items appended to the list.
result: pass

### 6. Open on GitHub Link
expected: The viewer header includes an "Open on GitHub" link. Clicking it opens the repository on github.com in a new tab.
result: pass

### 7. Rate Limit Warning Banner
expected: When GitHub API remaining quota drops below 500, a warning banner appears in the viewer indicating the rate limit is running low. (May need to trigger many API calls to observe this.)
result: pass

### 8. Loading and Empty States
expected: When a tab is loading data, animated skeleton rows appear. If a repo has no issues/PRs/commits, an appropriate empty state message is shown instead of a blank area.
result: pass

## Summary

total: 8
passed: 8
issues: 0
pending: 0
skipped: 0

## Gaps

[none yet]
