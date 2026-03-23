---
phase: 07-infrastructure-fixes
plan: 01
subsystem: infra
tags: [shiki, syntax-highlighting, singleton, globalThis, synthwave-84]

# Dependency graph
requires: []
provides:
  - "Shiki singleton with globalThis pattern preventing HMR memory leaks"
  - "Synthwave-84 theme constants (SHIKI_THEME, SHIKI_COLOR_REPLACEMENTS)"
affects: [08-file-viewer-panel]

# Tech tracking
tech-stack:
  added: []
  patterns: [globalThis singleton for dev-mode HMR safety]

key-files:
  created: []
  modified:
    - src/lib/shiki.ts
    - src/app/(viewer)/[owner]/[repo]/blob/[[...path]]/page.tsx

key-decisions:
  - "Use globalForShiki pattern matching prisma.ts for consistency"
  - "Export SHIKI_THEME and SHIKI_COLOR_REPLACEMENTS as constants for all callers"
  - "Replace synthwave-84 default bg #262335 with app card bg #16162a"

patterns-established:
  - "globalThis singleton: all long-lived singletons use globalForX pattern"
  - "Theme constants: callers import SHIKI_THEME and SHIKI_COLOR_REPLACEMENTS from @/lib/shiki"

# Metrics
duration: 4min
completed: 2026-03-23
---

# Phase 7 Plan 1: Shiki Singleton Hardening Summary

**Shiki highlighter hardened with globalThis singleton pattern and synthwave-84 cyberpunk theme with color replacements**

## Performance

- **Duration:** 4 min
- **Started:** 2026-03-23T01:21:45Z
- **Completed:** 2026-03-23T01:25:46Z
- **Tasks:** 2
- **Files modified:** 2

## Accomplishments
- Replaced module-level singleton with globalThis pattern preventing HMR memory leaks in dev mode
- Switched syntax highlighting theme from github-dark to synthwave-84 with cyberpunk color replacements
- Exported reusable theme constants (SHIKI_THEME, SHIKI_COLOR_REPLACEMENTS) for all callers
- Verified zero type errors and clean build

## Task Commits

Each task was committed atomically:

1. **Task 1: Rewrite Shiki singleton with globalThis pattern and synthwave-84 theme** - `e82ab3b` (feat)
2. **Task 2: Verify build passes with zero type errors** - `461c4de` (fix)

## Files Created/Modified
- `src/lib/shiki.ts` - Rewrote with globalForShiki singleton, synthwave-84 theme, exported constants
- `src/app/(viewer)/[owner]/[repo]/blob/[[...path]]/page.tsx` - Updated to use SHIKI_THEME and SHIKI_COLOR_REPLACEMENTS constants

## Decisions Made
- Matched prisma.ts globalThis pattern exactly for codebase consistency
- Exported theme and color replacement as named constants rather than hardcoding in callers

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Fixed blob viewer still referencing removed github-dark theme**
- **Found during:** Task 2 (build verification)
- **Issue:** `page.tsx` in blob viewer route hardcoded `theme: "github-dark"` but highlighter no longer loads that theme, causing runtime crash
- **Fix:** Updated both codeToHtml calls to use imported SHIKI_THEME and SHIKI_COLOR_REPLACEMENTS constants
- **Files modified:** src/app/(viewer)/[owner]/[repo]/blob/[[...path]]/page.tsx
- **Verification:** tsc --noEmit passes, next build succeeds
- **Committed in:** 461c4de (Task 2 commit)

---

**Total deviations:** 1 auto-fixed (1 bug)
**Impact on plan:** Essential fix -- without it, all syntax highlighting would crash at runtime. No scope creep.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Shiki singleton hardened and ready for Phase 8 file viewer panel work
- All callers use exported constants, making future theme changes single-point

---
*Phase: 07-infrastructure-fixes*
*Completed: 2026-03-23*
