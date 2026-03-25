---
phase: 14-login-screen-refactor
plan: 03
subsystem: ui
tags: [react, tailwind, animations, login, split-panel, responsive, middleware]

# Dependency graph
requires:
  - phase: 14-01
    provides: "GridOverlay, GlowOrbs, ParticleField atmospheric effect components"
  - phase: 14-02
    provides: "LoginCard, LoginThemePicker, LoginButton components"
  - phase: 10-thegridcn-ui-refactor-and-theming
    provides: "Theme system with CSS variable tokens and font stack"
provides:
  - "HeroPanel: left panel with logo, tagline, bullets, and atmospheric effects"
  - "LoginPanel: right panel composing LoginCard and LoginThemePicker with glow bleed"
  - "LoginPage: client orchestrator with cinematic entrance animations and responsive layout"
  - "page.tsx: thin server component with auth check rendering LoginPage"
  - "Middleware fix: static assets (SVG/PNG/JPG/ICO) excluded from auth redirect"
affects: []

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "CSS keyframe entrance animations with staggered animation-delay in a self-contained style tag"
    - "prefers-reduced-motion gate wrapping all animation init"
    - "Thin server page.tsx pattern: auth check only, delegate to client component"

key-files:
  created:
    - src/components/login/hero-panel.tsx
    - src/components/login/login-panel.tsx
    - src/components/login/login-page.tsx
  modified:
    - src/app/login/page.tsx
    - src/middleware.ts

key-decisions:
  - "Entrance animation defined in inline style tag inside LoginPage (self-contained, matching phase 08 pattern)"
  - "prefers-reduced-motion: render immediately visible, skip all animation-delay staggering"
  - "HeroPanel hidden on mobile (hidden lg:flex), LoginPanel full-width on mobile with small logo above card"
  - "Glow bleed on LoginPanel left edge via small low-opacity orb clipped to the left side"
  - "Middleware static asset exclusion added after logo was blocked for unauthenticated users"

patterns-established:
  - "Login page: server page.tsx handles auth check only; client LoginPage handles all rendering"
  - "Split layout: w-1/2 halves with hidden/flex breakpoint controls at lg"

# Metrics
duration: 12min
completed: 2026-03-25
---

# Phase 14 Plan 03: Login Page Composition Summary

**Split-panel login page with 50/50 hero/card layout, cinematic 2s entrance animation, mobile-responsive card-only view, and middleware fix for static asset auth bypass**

## Performance

- **Duration:** 12 min
- **Started:** 2026-03-25T08:58:51Z
- **Completed:** 2026-03-25T09:09:12Z
- **Tasks:** 2 (1 auto, 1 checkpoint)
- **Files modified:** 5

## Accomplishments
- HeroPanel composes GlowOrbs, GridOverlay, and ParticleField behind hero content (logo with glow halo, tagline, 3 feature bullets)
- LoginPanel composes LoginCard and LoginThemePicker with glow bleed from left edge
- LoginPage orchestrates the split layout with a 5-step cinematic entrance sequence (~2s staggered) and prefers-reduced-motion support
- page.tsx reduced to auth check only — all JSX and old destructive token markup removed
- Middleware updated to skip auth redirect for static asset extensions (SVG/PNG/JPG/ICO)

## Task Commits

Each task was committed atomically:

1. **Task 1: Hero panel, login panel, and page orchestrator** - `5ed8ac0` (feat)
2. **Deviation: Static asset middleware fix** - `a7901f6` (fix)

**Plan metadata:** (created in this session)

## Files Created/Modified
- `src/components/login/hero-panel.tsx` - Logo with glow halo, tagline, feature bullets, layered atmospheric effects
- `src/components/login/login-panel.tsx` - LoginCard + LoginThemePicker with left-side glow bleed, mobile small logo
- `src/components/login/login-page.tsx` - Split-layout orchestrator with staggered CSS entrance animation sequence
- `src/app/login/page.tsx` - Thin server component: auth check + redirect only, renders LoginPage
- `src/middleware.ts` - Added static asset extension exclusion from auth redirect matcher

## Decisions Made
- Entrance animation uses CSS keyframes in an inline `<style>` tag inside LoginPage, consistent with phase 08 pattern
- prefers-reduced-motion fully bypasses all animations (elements render immediately visible with no delay)
- Hero hidden on mobile (`hidden lg:flex`) — only login card shown with small logo above it (`lg:hidden`)
- Glow bleed on right panel implemented as a low-opacity positioned orb on the left edge of LoginPanel

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Auth middleware blocked SVG logo on login page for unauthenticated users**
- **Found during:** Task 2 (visual verification checkpoint — logo was missing from login page)
- **Issue:** The Next.js auth middleware was intercepting requests for `/RepoVault-Transparent.svg` and redirecting to `/login`, causing the hero panel logo to fail to load for logged-out users
- **Fix:** Updated `src/middleware.ts` matcher config to exclude requests with static asset extensions (`.svg`, `.png`, `.jpg`, `.ico`, `.webp`, `.gif`, `.css`, `.js`, `.woff`, `.woff2`) from the auth middleware path
- **Files modified:** `src/middleware.ts`
- **Verification:** Logo visible on login page without authentication; existing auth-protected routes unaffected
- **Committed in:** `a7901f6` (separate fix commit)

---

**Total deviations:** 1 auto-fixed (Rule 1 - Bug)
**Impact on plan:** Fix was essential for the login page to render correctly. Static assets should never be subject to auth redirects.

## Issues Encountered

During visual verification (Task 2 checkpoint), the RepoVault logo was not rendering in the hero panel. Investigation revealed the auth middleware was matching all routes including public static files in the `public/` directory. The middleware matcher was updated to exclude standard static asset extensions, which resolved the issue immediately.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

Phase 14 (Login Screen Refactor) is complete. The login page fully implements the planned cinematic cyberpunk design:
- 50/50 split layout on desktop, card-only on mobile
- Atmospheric effects (grid overlay, particle field, glow orbs) on hero panel
- Cinematic 2s entrance animation sequence
- Mini theme picker with name flash feedback
- All 6 themes work correctly
- Zero destructive token references in any login component
- Static assets correctly excluded from auth middleware

---
*Phase: 14-login-screen-refactor*
*Completed: 2026-03-25*

## Self-Check: PASSED
- All 5 created/modified files verified
- Both task commits verified (5ed8ac0, a7901f6)
