---
status: complete
phase: 08-in-pane-file-viewer
source: 08-01-SUMMARY.md, 08-02-SUMMARY.md, 08-03-SUMMARY.md
started: 2026-03-24T20:35:00Z
updated: 2026-03-24T20:40:00Z
---

## Current Test

[testing complete]

## Tests

### 1. In-Pane File Display
expected: Open the slide-in viewer pane for any repo. Go to the Code tab and click a source file. File content renders inside the pane with syntax highlighting — no new browser tab/window opens.
result: pass

### 2. Syntax Highlighting Theme
expected: When viewing a code file (.ts, .tsx, .js, etc.), the code should display with color syntax highlighting using the Synthwave-84 color theme (purple/pink/cyan tones on dark background).
result: pass

### 3. File Header Bar
expected: When viewing a file, a header bar should appear showing the file icon, language badge, file size, a copy button, and a "View on GitHub" link.
result: pass

### 4. Breadcrumb Navigation
expected: When viewing a file, a breadcrumb bar appears above the content showing the full file path. Clicking a directory segment in the breadcrumb navigates back to that directory in the tree.
result: pass

### 5. Back Navigation to Tree
expected: When viewing a file, clicking the back button returns to the directory tree view, expanded to the parent directory of the file you were viewing.
result: pass

### 6. Image File Preview
expected: Click an image file (PNG, JPG, SVG) in the file tree. An inline image preview should render with the image dimensions displayed.
result: pass

### 7. Binary File Handling
expected: Click a binary file (e.g., a compiled file or font) in the file tree. A placeholder message should appear indicating it's a binary file, with a link to view on GitHub.
result: pass

### 8. Large File Truncation
expected: Open a file with more than 2000 lines. A truncation notice/banner should appear indicating the file was truncated, with a "View on GitHub" link to see the full file.
result: pass

### 9. Inline Viewer on Projects Page
expected: Navigate to a project detail page. Open the code browser for a repo in that project. Click a file — the same in-pane file viewing experience (syntax highlighting, breadcrumbs, back navigation) should work identically to the slide-in pane.
result: pass

### 10. File Selection Resets on Repo Change
expected: While viewing a file in the pane, switch to a different repo. The file view should reset back to the directory tree (not show stale content from the previous repo).
result: pass

## Summary

total: 10
passed: 10
issues: 0
pending: 0
skipped: 0

## Gaps

[none yet]
