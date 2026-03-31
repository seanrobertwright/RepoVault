---
phase: 08-in-pane-file-viewer
plan: 01
subsystem: ui
tags: [shiki, react-query, file-viewer, syntax-highlighting]

requires:
  - phase: 07-infrastructure-fixes
    provides: Shiki singleton with SHIKI_THEME and SHIKI_COLOR_REPLACEMENTS constants
provides:
  - FileContentData type-discriminated hook (text/image/binary) with Shiki highlighting
  - Shared file utility module (getFileIcon, formatFileSize, isImageFile, isBinaryContent)
affects: [08-02-PLAN, 08-03-PLAN]

tech-stack:
  added: []
  patterns: [type-discriminated union for file content, truncation-before-highlight]

key-files:
  created: [src/lib/file-utils.ts]
  modified: [src/hooks/use-file-content.ts, src/components/github-viewer/FileTreeBrowser.tsx]

key-decisions:
  - "queryKey changed from 'blob' to 'file-content' to avoid cache collisions"
  - "2000-line truncation applied before Shiki highlighting for performance"
  - "Shiki fallback chain: language -> plaintext -> escaped HTML"

patterns-established:
  - "Type-discriminated FileContentData: text/image/binary with appropriate null fields"
  - "Shared file-utils module for file type detection and icon mapping"

duration: 3min
completed: 2026-03-23
---

# Phase 8 Plan 01: Data Layer for In-Pane File Viewer Summary

**Type-discriminated useFileContent hook with client-side Shiki highlighting, 2000-line truncation, and shared file utility module**

## Performance

- **Duration:** 3 min
- **Started:** 2026-03-23T03:01:25Z
- **Completed:** 2026-03-23T03:04:02Z
- **Tasks:** 1
- **Files modified:** 3

## Accomplishments
- Created shared file-utils module extracting getFileIcon, formatFileSize from FileTreeBrowser
- Added isImageFile and isBinaryContent utilities for file type detection
- Rewrote useFileContent hook with FileContentData type-discriminated interface (text/image/binary)
- Integrated Shiki highlighting with 3-tier fallback (language, plaintext, escaped HTML)
- Truncation to 2000 lines applied before highlighting for performance

## Task Commits

Each task was committed atomically:

1. **Task 1: Extract file utilities and create enhanced useFileContent hook** - `ab4870c` (feat)

**Plan metadata:** [pending] (docs: complete plan)

## Files Created/Modified
- `src/lib/file-utils.ts` - Shared file utility functions (getFileIcon, formatFileSize, isImageFile, isBinaryContent, IMAGE_EXTENSIONS)
- `src/hooks/use-file-content.ts` - Enhanced hook with Shiki highlighting and type-discriminated FileContentData
- `src/components/github-viewer/FileTreeBrowser.tsx` - Refactored to import utilities from file-utils module

## Decisions Made
- Changed queryKey from "blob" to "file-content" to avoid cache collisions with existing blob queries
- Applied 2000-line truncation before Shiki highlighting (not after) per research pitfall guidance
- Three-tier Shiki fallback: detected language -> plaintext -> raw escaped HTML

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- FileContentData interface ready for FileContentPanel consumption in Plan 02
- Shared file-utils module ready for import by any component
- Build passes clean with zero type errors

---
*Phase: 08-in-pane-file-viewer*
*Completed: 2026-03-23*
