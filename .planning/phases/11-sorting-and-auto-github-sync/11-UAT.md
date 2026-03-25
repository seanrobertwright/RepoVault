---
status: complete
phase: 11-sorting-and-auto-github-sync
source: 11-01-SUMMARY.md, 11-02-SUMMARY.md, 11-03-SUMMARY.md, 11-04-SUMMARY.md
started: 2026-03-24T20:56:00Z
updated: 2026-03-24T21:02:00Z
---

## Current Test

[testing complete]

## Tests

### 1. Sort Dropdown on Dashboard
expected: On the Dashboard page, a sort dropdown should appear near the search bar (right side). Clicking it reveals 5 options: A-Z, Z-A, Stars, Forks, Activity. Selecting one re-orders the repo cards accordingly.
result: pass

### 2. Sort Dropdown on All Repos
expected: Navigate to All Repos page. The same sort dropdown should appear. Selecting a sort option re-orders repos on this page too.
result: pass

### 3. Sort Dropdown on Trending
expected: On the Trending page, a sort dropdown should appear. Sorting should apply to both "For You" and "Explore" sections.
result: pass

### 4. Sort Dropdown on Projects Detail
expected: Go to a Project detail page. A sort dropdown should appear. At default sort (A-Z), repos should respect drag-and-drop order. Selecting a non-default sort overrides drag order.
result: pass

### 5. Sort Dropdown on Scout
expected: Get AI Scout recommendations. A sort dropdown should appear (only when repo results are visible). Sorting re-orders the recommended repo cards.
result: pass

### 6. Sort Preference Persists Across Pages
expected: Set sort to "Stars" on Dashboard. Navigate to All Repos or Trending — the sort preference should carry over (same selection active).
result: pass

### 7. Sync Interval on Settings Page
expected: Go to Settings page. A "GitHub Sync" card should show a dropdown with sync interval options (e.g., 1 hour, 6 hours, 1 day, etc.). Changing the interval should save automatically with a "Saved" indicator.
result: pass

### 8. Auto-Sync on Dashboard Load
expected: With sync interval set (not "Never"), navigate to Dashboard. If data is stale (older than the configured interval), a syncing indicator/spinner should appear while repos are automatically refreshed from GitHub.
result: pass

### 9. Last Synced Timestamp Display
expected: On the Dashboard, below or near the import/sync area, a "Last synced" timestamp should display showing relative time (e.g., "5 minutes ago") with the absolute date/time visible on hover or inline.
result: pass

### 10. Re-Sync Button
expected: On the Dashboard, a re-sync button should be available to manually trigger a GitHub sync regardless of the staleness interval. Clicking it shows the syncing indicator and refreshes data.
result: pass

## Summary

total: 10
passed: 10
issues: 0
pending: 0
skipped: 0

## Gaps

[none yet]
