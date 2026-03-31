---
phase: 08-in-pane-file-viewer
verified: 2026-03-23T03:23:15Z
status: gaps_found
score: 4/5 must-haves verified
re_verification: false
gaps:
  - truth: Binary files show a type indicator and download link
    status: partial
    reason: The binary view in FileContentPanel uses data.htmlUrl (GitHub blob page) for its anchor, not data.downloadUrl (raw file URL). The success criterion requires a download link. useFileContent correctly fetches and populates downloadUrl from the GitHub API download_url field, but FileContentPanel line 208 ignores it for binary files.
    artifacts:
      - path: src/components/github-viewer/FileContentPanel.tsx
        issue: Line 208 binary view anchor uses data.htmlUrl not data.downloadUrl. The hook populates downloadUrl correctly but the component uses the GitHub page link instead of the raw download URL.
    missing:
      - Change the binary view anchor href from data.htmlUrl to data.downloadUrl with data.htmlUrl as fallback to provide a direct download link
human_verification:
  - test: Navigate to any repo code tab and click a text file
    expected: Syntax-highlighted file content appears inside the pane with breadcrumb bar; no new browser tab opens
    why_human: Cannot verify absence of browser navigation or visual rendering programmatically
  - test: Click a file exceeding 2000 lines
    expected: Truncation banner showing Showing 2000 of N lines with View full file link
    why_human: Requires a real large file to trigger truncation path
  - test: Click an image file png jpg gif svg in the file tree
    expected: Image renders inline with pixel dimensions below it
    why_human: Requires actual GitHub API response and browser image load
  - test: Click breadcrumb directory segments then press back arrow
    expected: Directory segment calls onNavigateToDir; back arrow returns to directory tree
    why_human: Requires interactive UI state verification
---
# Phase 8: In-Pane File Viewer Verification Report

**Phase Goal:** Clicking a file in the code browser displays syntax-highlighted content inside the pane instead of opening GitHub
**Verified:** 2026-03-23T03:23:15Z
**Status:** gaps_found (4/5 truths verified -- 1 partial)
**Re-verification:** No -- initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Clicking a file renders syntax-highlighted content inside the pane -- no browser navigation | VERIFIED | FileTreeBrowser.handleClick calls onFileSelect(path) when prop is provided. Both GitHubViewerPane and InlineGitHubViewer pass onFileSelect. window.open is strictly the fallback for callers without onFileSelect. FileContentPanel renders conditionally when selectedFile is non-null. |
| 2 | File viewer uses synthwave-84 theme with cyberpunk background colors | VERIFIED | shiki.ts exports SHIKI_THEME = synthwave-84 and SHIKI_COLOR_REPLACEMENTS mapping #262335 to #16162a. useFileContent imports and applies both in codeToHtml. FileContentPanel uses #0d0d1a #12122a #16162a backgrounds matching the cyberpunk palette. |
| 3 | A breadcrumb bar shows the file path and allows navigating back to the directory tree | VERIFIED | FileContentPanel has a sticky breadcrumb bar lines 43-72 with clickable directory segments calling onNavigateToDir and ArrowLeft back button calling onBack. Parent components restore treeInitialPath on back navigation. |
| 4 | Binary files show a type indicator and download link; image files render an inline preview | PARTIAL | Image inline rendering with onLoad dimension tracking: verified. Binary view shows file icon name size and View on GitHub anchor -- but anchor uses htmlUrl (GitHub blob page) not downloadUrl (raw file URL from API). Hook populates downloadUrl correctly but component ignores it for binary. |
| 5 | Files exceeding 2000 lines display a truncation notice with a View on GitHub link | VERIFIED | MAX_DISPLAY_LINES = 2000 in useFileContent. Truncation applied before Shiki highlighting. FileContentPanel truncation banner at lines 163-177 shows Showing 2000 of N lines and links to data.htmlUrl. |

**Score:** 4/5 truths verified (1 partial)
### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| src/lib/file-utils.ts | getFileIcon formatFileSize isImageFile isBinaryContent IMAGE_EXTENSIONS | VERIFIED | All 5 exports present and substantive. isImageFile checks IMAGE_EXTENSIONS Set. isBinaryContent returns true when content is null. |
| src/hooks/use-file-content.ts | Enhanced hook with Shiki highlighting type detection 2000-line truncation | VERIFIED | Exports FileContentData and useFileContent. Three-tier Shiki fallback. queryKey = file-content. staleTime = 10 min. |
| src/components/github-viewer/FileContentPanel.tsx | In-pane file viewer with text/image/binary rendering breadcrumbs loading/error states | VERIFIED | 233-line component. All three content types handled. Loading skeleton error fallback header bar copy button fade transition. |
| src/components/github-viewer/FileTreeBrowser.tsx | onFileSelect and initialPath props; imports from file-utils | VERIFIED | Props at lines 34-35. onFileSelect threaded through FileRow hierarchy. initialPath useEffect resets expandedDirs. Imports from @/lib/file-utils. |
| src/components/github-viewer/GitHubViewerPane.tsx | FileContentPanel wired in code tab with selectedFile state | VERIFIED | selectedFile and treeInitialPath state at lines 90-91. Conditional render at lines 361-389. Reset on repo change at line 132. |
| src/components/projects/inline-github-viewer.tsx | Identical wiring pattern as GitHubViewerPane | VERIFIED | Same pattern: selectedFile treeInitialPath conditional render at lines 151-179 reset on repoId change at line 58. |

### Key Link Verification

| From | To | Via | Status | Details |
|------|-----|-----|--------|---------|
| useFileContent | /api/github/blob | fetch in queryFn | WIRED | Line 37 fetch; full response consumed for name size downloadUrl htmlUrl content |
| useFileContent | src/lib/shiki.ts | getHighlighter SHIKI_THEME SHIKI_COLOR_REPLACEMENTS | WIRED | Line 3 imports all three; getHighlighter at line 92; constants used in codeToHtml options |
| FileTreeBrowser | src/lib/file-utils | getFileIcon formatFileSize | WIRED | Line 19 import; both used in FileRow at lines 309 and 357 |
| FileContentPanel | useFileContent | useFileContent hook | WIRED | Line 4 import; called at line 27 with owner name filePath branch |
| FileContentPanel | CodeView | renders highlightedHtml | WIRED | Line 5 import; used at line 162 with data.highlightedHtml and data.lineCount |
| GitHubViewerPane | FileContentPanel | conditional render in code tab | WIRED | Line 37 import; lines 361-378 render with onBack and onNavigateToDir callbacks |
| InlineGitHubViewer | FileContentPanel | conditional render in code tab | WIRED | Line 20 import; lines 152-168 render with identical prop pattern |
### Requirements Coverage

| Requirement | Status | Blocking Issue |
|-------------|--------|----------------|
| FILE-01: Clicking file renders in-pane with syntax highlighting | SATISFIED | All three file types handled |
| FILE-02: synthwave-84 theme with cyberpunk colors | SATISFIED | SHIKI_THEME + SHIKI_COLOR_REPLACEMENTS applied |
| FILE-03: Breadcrumb bar with back navigation | SATISFIED | Sticky bar with clickable segments and back button |
| FILE-04: Binary type indicator and download link; image inline preview | PARTIAL | Binary shows GitHub page link not raw download URL; image preview verified |
| FILE-05: 2000-line truncation with View on GitHub link | SATISFIED | MAX_DISPLAY_LINES = 2000 enforced before highlighting |
| VIEW-11: No file click navigates to GitHub | SATISFIED | window.open is fallback-only; both wired callers provide onFileSelect |

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| FileTreeBrowser.tsx | 320 | window.open fallback when onFileSelect absent | Info | Intentional backward-compatibility; both wired callers provide onFileSelect |
| github-viewer/ | -- | .tmp editor artifact files in directory | Info | Not production code; temp files from edit tool; no build impact |

### Human Verification Required

1. **In-pane file rendering (end-to-end)**
   Test: Navigate to any repo, open code tab, click a text file
   Expected: Syntax-highlighted file content appears in-pane with line numbers; no new browser tab opens
   Why human: Cannot verify absence of browser navigation or Shiki rendering output programmatically

2. **2000-line truncation notice**
   Test: Click a file with more than 2000 lines
   Expected: Truncation banner shows Showing 2,000 of N lines with View full file link
   Why human: Requires a real large file in a tracked repo

3. **Image file inline preview**
   Test: Click an image file (png jpg gif svg) in the file tree
   Expected: Image renders inline with pixel dimensions below it
   Why human: Requires actual GitHub API response and browser image load

4. **Breadcrumb back navigation**
   Test: Click into a nested file; click a parent directory segment in breadcrumb bar
   Expected: File view closes and tree restores to that directory
   Why human: Requires interactive UI state verification

### Gaps Summary

One gap exists against ROADMAP success criterion 4. The binary file view links to data.htmlUrl (the GitHub blob page) rather than data.downloadUrl (the raw download URL from the GitHub API). The success criterion requires a download link for binary files. The useFileContent hook correctly fetches and returns downloadUrl from the API response but FileContentPanel at line 208 uses htmlUrl for binary files instead.

The fix is a one-line change: replace the binary anchor href from data.htmlUrl to data.downloadUrl with data.htmlUrl as fallback, and update the link label to reflect download intent.

This is a minor gap. The core phase goal -- in-pane file viewing with syntax highlighting replacing window.open navigation -- is fully achieved across both pane types. The binary download link distinction does not block the primary user flow.

---

_Verified: 2026-03-23T03:23:15Z_
_Verifier: Claude (gsd-verifier)_