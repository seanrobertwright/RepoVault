---
phase: 12-configurable-glow-intensity
plan: 01
subsystem: ui
tags: [css-variables, oklch, glow, provider, prisma, context-api]

# Dependency graph
requires:
  - phase: 10-thegridcn-ui-refactor-and-theming
    provides: "Theme system with 6 themes, CSS variables, ThemeProvider pattern"
  - phase: 11-sorting-and-auto-github-sync
    provides: "UserSettings model, settings sync API route"
provides:
  - "CSS glow variable system with 4 intensity levels (off/light/medium/heavy)"
  - "GlowProvider context with useGlow hook"
  - "Flash-free glow persistence via blocking script"
  - "glowLevel column on UserSettings with API support"
  - "Glow pulse keyframe animation for neon-card hover"
affects: [12-02-settings-ui, future-component-glow-consumers]

# Tech tracking
tech-stack:
  added: []
  patterns: ["data-glow attribute selector for CSS variable override", "oklch relative color syntax for theme-aware glow", "DB-seeding on first visit when localStorage empty"]

key-files:
  created:
    - "src/components/providers/glow-provider.tsx"
  modified:
    - "src/app/globals.css"
    - "src/app/layout.tsx"
    - "prisma/schema.prisma"
    - "src/app/api/settings/sync/route.ts"

key-decisions:
  - "GlowProvider follows ThemeProvider pattern exactly for consistency"
  - "data-glow medium level matches existing --glow values for seamless default"
  - "Fire-and-forget DB sync on glow change (no await, no error handling)"

patterns-established:
  - "data-attribute CSS override: data-glow selectors placed after data-theme for specificity"
  - "DB-seeding pattern: fetch from API when localStorage empty on new device"

# Metrics
duration: 4min
completed: 2026-03-24
---

# Phase 12 Plan 01: Glow Infrastructure Summary

**CSS glow variable system with 4 intensity levels via data-glow attribute, GlowProvider context with DB-seeding, and flash-free blocking script**

## Performance

- **Duration:** 4 min
- **Started:** 2026-03-24T23:03:35Z
- **Completed:** 2026-03-24T23:07:20Z
- **Tasks:** 2
- **Files modified:** 5

## Accomplishments
- All 6 themes define --glow-color for oklch relative color syntax
- 4 glow levels (off/light/medium/heavy) override --glow and --glow-muted via data-glow attribute selectors
- GlowProvider context with DB-seeding on first visit (new device with no localStorage)
- Blocking script sets data-glow before first paint to prevent flash
- Prisma schema extended with glowLevel column, API route handles GET/PUT
- Glow pulse keyframe animation with neon-card hover integration

## Task Commits

Each task was committed atomically:

1. **Task 1: CSS glow variable system + pulse keyframe** - `a9af35c` (feat)
2. **Task 2: GlowProvider + blocking script + schema + API** - `479f628` (feat)

## Files Created/Modified
- `src/app/globals.css` - Added --glow-color to 6 themes, data-glow selectors, pulse keyframe, hover rules
- `src/components/providers/glow-provider.tsx` - New GlowProvider context with useGlow hook and DB-seeding
- `src/app/layout.tsx` - Updated blocking script for glow, added GlowProvider wrapper
- `prisma/schema.prisma` - Added glowLevel column to UserSettings
- `src/app/api/settings/sync/route.ts` - Added glowLevel to GET/PUT handlers

## Decisions Made
- GlowProvider follows ThemeProvider pattern exactly for codebase consistency
- data-glow="medium" level matches existing --glow CSS values so default is seamless
- Fire-and-forget DB sync on glow change (no await, no error handling) per user decision
- Used `0 0 0 transparent` for Off level (works for both box-shadow and text-shadow)

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Regenerated Prisma client after schema change**
- **Found during:** Task 2 (schema update)
- **Issue:** TypeScript errors on glowLevel property after adding column -- Prisma client was stale
- **Fix:** Ran `npx prisma generate` to regenerate client types
- **Files modified:** src/generated/prisma/ (auto-generated)
- **Verification:** `npx tsc --noEmit` passes clean
- **Committed in:** 479f628 (part of Task 2 commit)

---

**Total deviations:** 1 auto-fixed (1 blocking)
**Impact on plan:** Standard Prisma workflow step. No scope creep.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Glow infrastructure complete, ready for settings UI (plan 12-02)
- useGlow hook available for settings page glow level selector
- All existing shadow-[var(--glow)] and shadow-[var(--glow-muted)] references respond to data-glow level automatically

---
*Phase: 12-configurable-glow-intensity*
*Completed: 2026-03-24*
