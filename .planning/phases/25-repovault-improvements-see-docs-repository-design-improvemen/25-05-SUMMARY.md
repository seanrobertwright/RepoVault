---
phase: 25-repovault-improvements-see-docs-repository-design-improvemen
plan: "05"
subsystem: ui-config
tags: [D-07, dev-overlay, next-config, notification-badge, color-semantics]
requires: [25-02, 25-03, 25-04]
provides:
  - devIndicators-config
  - de-alarmed-notification-badge
affects:
  - next.config.ts
  - src/components/notifications/notification-bell.tsx
tech-stack:
  added: []
  patterns:
    - "Next.js devIndicators framework dev-overlay repositioning (dev-only, no app UI)"
    - "D-05 color semantics: red reserved for destructive/warning; routine counts use theme accent"
key-files:
  created:
    - src/__tests__/next-config.test.ts
  modified:
    - next.config.ts
    - src/components/notifications/notification-bell.tsx
decisions:
  - "D-07 'N Issues' pill is the Next.js dev-tools overlay (framework, dev-only) — resolved via next.config.ts devIndicators, NOT app UI; the review's 'move to Settings / relabel' options were moot because no app component renders the pill."
  - "Chose devIndicators: { position: 'bottom-right' } (keep the framework dev tool, clear the bottom-left nav) over devIndicators: false (fully disable)."
  - "Notification unread badge retinted from bg-destructive (alarm-red) to bg-primary/text-primary-foreground per D-05 color semantics."
  - "Scope fence honored: theme-switcher six-theme dots and AI-status green 'connected' pill left untouched."
metrics:
  duration: ~9m
  completed: 2026-07-10
  tasks: 2
  files: 3
status: complete
---

# Phase 25 Plan 05: Quiet the "3 Issues" Alarm (D-07) Summary

Resolved D-07 by repositioning the Next.js 16 dev-tools overlay via a one-line `next.config.ts` `devIndicators` config (framework dev-only affordance, never in the production/standalone build) and running the adjacent rainbow-accent audit, retinting the notification unread badge off alarm-red to the theme accent while leaving the six-theme switcher dots and the legitimate AI-status green "connected" pill untouched.

## What Was Built

**Task 1 — Dev overlay repositioned (`next.config.ts`)**
- Added `devIndicators: { position: "bottom-right" }` to `nextConfig` with an explanatory comment noting it is a framework dev-tools overlay (shown only by `next dev`, never in the production/standalone build) and NOT an application error surface.
- Left `output: "standalone"`, the CSP `headers`, `redirects`, `images`, and `serverExternalPackages` unchanged.
- Added `src/__tests__/next-config.test.ts` asserting `devIndicators.position === "bottom-right"` (accepting `false` as an alternative), `output === "standalone"`, and that the Content-Security-Policy header is still emitted (guards against config regression).

**Task 2 — Rainbow-accent audit (`notification-bell.tsx`)**
- Retinted the notification unread-count badge from `bg-destructive text-white` (alarm-red) to `bg-primary text-primary-foreground`, keeping `rounded-full`, min-width, and the `99+` cap, so a routine unread count no longer reads as an error (red reserved for destructive/warning per D-05).
- Audit findings: the AI-status green "connected" pill (`src/components/layout/ai-status-indicator.tsx`) is legitimate success semantics — left unchanged. The six-theme switcher color dots (`src/components/layout/theme-switcher.tsx`) are the scope fence — NOT modified (confirmed absent from the diff).

## Verification

- `npx vitest run src/__tests__/next-config.test.ts` — 3/3 passed (devIndicators set, output standalone, CSP intact).
- `npm run type-check` — clean (TypeScript accepts `devIndicators` against the `NextConfig` type).
- `npm test` — full suite green, 489/489 tests across 90 files.
- Scope fence: `git status` shows `theme-switcher.tsx` untouched; only `next.config.ts`, `notification-bell.tsx`, and the new config test are in this plan's diff.

## Deviations from Plan

None — plan executed exactly as written. Both `devIndicators` and the badge retint used the primary/recommended options (`position: "bottom-right"` and `bg-primary`/`text-primary-foreground`); the AI-status green and theme dots were audited and correctly preserved.

## Commits

- `8bfc3d3` feat(25-05): reposition Next.js dev overlay via devIndicators (D-07)
- `fae3e7d` fix(25-05): de-alarm notification unread badge to theme accent (D-07)

## Human UAT (dev-only)

- Run `npm run dev` and confirm the "N Issues" dev overlay is no longer under the bottom-left nav (now bottom-right); confirm it is absent from `npm run build` output.
- Confirm the notification unread badge reads as an accent count (not alarm-red); the theme-switcher dots and AI-status "connected" pill are unchanged.

## Self-Check: PASSED

All created/modified files exist on disk; both task commits (`8bfc3d3`, `fae3e7d`) present in git history.
