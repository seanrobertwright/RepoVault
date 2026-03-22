---
status: diagnosed
phase: 04-polish-and-viewer-completion
source: 04-01-SUMMARY.md, 04-02-SUMMARY.md, 04-03-SUMMARY.md
started: 2026-03-22T11:15:00Z
updated: 2026-03-22T11:28:00Z
---

## Current Test

[testing complete]

## Tests

### 1. Management Tab with Branches
expected: In the viewer, a "Management" tab is available (7 tabs total). Clicking it shows a list of branches with a default badge (cyan) on the default branch and protected badges (orange) on protected branches.
result: pass

### 2. Settings Deep-Links for Owned Repos
expected: On the Management tab for a repo you own, a settings section shows deep-links in a grid: General, Collaborators, Branch Rules, and Danger Zone. Each opens GitHub settings in a new tab. For repos you don't own, this section is hidden.
result: pass

### 3. github.dev Shortcut
expected: In the Code tab, an "Open in github.dev" button appears in the header area. Clicking it opens the repo in github.dev in a new tab.
result: pass

### 4. URL Filter Persistence
expected: On the dashboard, applying filters (starred, forked, language, tags, search) updates the URL with query params like ?starred=1&language=Python. Refreshing the page restores those filters from the URL.
result: pass

### 5. Browser Back Button Undoes Filters
expected: Each filter change pushes a browser history entry. Pressing the back button undoes the last filter change.
result: pass

### 6. Repo Deduplication
expected: On the dashboard and All Repos page, repos that appear as both starred and forked are merged into a single card showing both star and fork badges rather than appearing twice.
result: pass

### 7. Viewer on All Repos Page
expected: Clicking a repo card on the All Repos page opens the GitHubViewerPane slide-in with all 7 tabs, same as the dashboard viewer.
result: pass

### 8. Viewer on Collections Page
expected: Clicking a repo card on a collection detail page opens the GitHubViewerPane slide-in viewer.
result: pass

### 9. Viewer on Trending Page
expected: Clicking a trending repo card opens the GitHubViewerPane. Clicking action buttons (star/fork) or external links does NOT open the viewer (stopPropagation works).
result: issue
reported: "clickong on a trending repo opens it in GitHub"
severity: major

## Summary

total: 9
passed: 8
issues: 1
pending: 0
skipped: 0

## Gaps

- truth: "Clicking a trending repo card opens the GitHubViewerPane slide-in viewer"
  status: failed
  reason: "User reported: clickong on a trending repo opens it in GitHub"
  severity: major
  test: 9
  root_cause: "Repo name is wrapped in an <a href={repo.url}> tag with stopPropagation that intercepts clicks before the parent div's handleCardClick can fire. The <a> navigates to GitHub instead of letting the card click handler open the viewer."
  artifacts:
    - path: "src/app/(dashboard)/trending/trending-client.tsx"
      issue: "Nested <a> tags around repo name (lines ~346-357 and ~434-443) use stopPropagation + href to GitHub, swallowing clicks meant for the viewer"
  missing:
    - "Remove <a> wrapper around repo name so parent div onClick fires handleCardClick"
    - "Move ExternalLink icon to action-buttons row (which already has stopPropagation) as standalone GitHub link"
  debug_session: ""
