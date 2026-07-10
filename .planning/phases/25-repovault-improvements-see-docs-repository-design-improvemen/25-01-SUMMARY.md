---
phase: 25-repovault-improvements-see-docs-repository-design-improvemen
plan: 01
subsystem: ui
tags: [glow, typography, orbitron, rajdhani, css, fouc, next-font]

# Dependency graph
requires:
  - phase: 12-configurable-glow-intensity
    provides: glow-level system (GlowProvider, thegridcn-glow localStorage key, light/medium/heavy CSS levels)
  - phase: 10-thegridcn-ui-refactor-and-theming
    provides: font tokens (--font-sans Rajdhani, --font-heading Orbitron) and global h1,h2 typography rule
provides:
  - Light-glow default baseline for new devices (both default read-sites flipped together)
  - Global h1,h2 rule scoped to body sans (Rajdhani) sentence case — Orbitron no longer the heading workhorse
  - Explicit Orbitron (--font-heading) re-asserted on the sidebar logo wordmark only
affects: [25-02, 25-03, 25-04, 25-05, 25-06, phase-25-visual-baseline]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Glow default lives in TWO coupled sites (GlowProvider prop default + layout.tsx FOUC inline script) — both must change together to avoid pre-hydration flash"
    - "Display font (Orbitron) is opt-in per-element via var(--font-heading), not a global heading default"

key-files:
  created:
    - src/components/providers/glow-provider.test.tsx
  modified:
    - src/components/providers/glow-provider.tsx
    - src/app/layout.tsx
    - src/app/globals.css
    - src/components/layout/sidebar.tsx

key-decisions:
  - "Kept a subtle letter-spacing (0.01em) on the scoped h1,h2 rule rather than deleting the block entirely — headings still fall back to --font-sans but retain a light refinement."
  - "Re-asserted Orbitron on the wordmark via the Tailwind arbitrary utility font-[family-name:var(--font-heading)] (no inline style) to match the codebase's className idiom."

patterns-established:
  - "Coupled-default pattern: a client-provided default and its FOUC inline-script twin are edited as a pair."

requirements-completed: [D-01, D-02]

coverage:
  - id: D1
    description: "New devices default to Light glow (not Medium); stored user glow preferences (localStorage/DB) are preserved."
    requirement: "D-01"
    verification:
      - kind: unit
        ref: "src/components/providers/glow-provider.test.tsx#defaults new devices (no stored value) to 'light'"
        status: pass
      - kind: unit
        ref: "src/components/providers/glow-provider.test.tsx#preserves a stored preference (stored 'heavy' is NOT overridden by the 'light' default)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Page titles and section headings render in Rajdhani sans sentence case; global h1,h2 no longer forces Orbitron + uppercase; README headings unchanged."
    requirement: "D-02"
    verification:
      - kind: manual_procedural
        ref: "Load any page — page titles/section headings are sans sentence-case; README headings unchanged"
        status: unknown
    human_judgment: true
    rationale: "Rendered typography (font face + case + calmer size) is a visual judgment; type-check/build prove no breakage but not the intended look."
  - id: D3
    description: "Sidebar RepoVault wordmark retains the Orbitron pixel face after the global-rule removal."
    requirement: "D-02"
    verification:
      - kind: manual_procedural
        ref: "Sidebar 'RepoVault' wordmark renders in the Orbitron pixel face"
        status: unknown
    human_judgment: true
    rationale: "Font-face rendering on a specific element requires visual confirmation."

# Metrics
duration: 9min
completed: 2026-07-10
status: complete
---

# Phase 25 Plan 01: Visual Baseline (Light glow default + scoped heading typography) Summary

**Flipped the default glow level from Medium to Light at both coupled read-sites, and retired Orbitron+uppercase as the global heading rule so page titles/section headings render in Rajdhani sentence case — with Orbitron re-asserted on the sidebar logo wordmark only.**

## Performance

- **Duration:** ~9 min
- **Completed:** 2026-07-10
- **Tasks:** 2
- **Files modified:** 4 (+1 created)

## Accomplishments
- **D-01:** New devices now default to the Light glow level. Changed both coupled sites together — the `GlowProvider` `defaultLevel` prop and the `layout.tsx` FOUC inline-script glow fallback — so there is no pre-hydration flash or split baseline. Stored preferences (localStorage `thegridcn-glow` and the DB seed) still win over the default.
- **D-02:** The global `h1, h2` rule no longer applies the Orbitron display font or forces uppercase; headings inherit `--font-sans` (Rajdhani) in sentence case (a subtle 0.01em letter-spacing retained).
- **D-02:** Orbitron (`--font-heading`) explicitly re-asserted on the sidebar `RepoVault` wordmark so the logo identity survives the global-rule removal. `--font-heading` token and `.readme-h1`/`.readme-h2` rules left untouched.
- Added `glow-provider.test.tsx` locking the Light default, stored-preference preservation, and explicit-override behavior.

## Task Commits

Each task was committed atomically:

1. **Task 1: D-01 — default glow Medium to Light (both default sites)** - `1b27def` (feat)
2. **Task 2: D-02 — scope global h1,h2 rule; keep Orbitron on the logo wordmark only** - `98a4b67` (feat)

**Plan metadata:** docs commit (this SUMMARY + STATE + ROADMAP)

## Files Created/Modified
- `src/components/providers/glow-provider.tsx` - `defaultLevel` prop default flipped `"medium"` → `"light"` (type, localStorage read, DB-seed branch untouched)
- `src/app/layout.tsx` - FOUC inline-script glow fallback flipped `||'medium'` → `||'light'` (theme `||'tron'` segment untouched)
- `src/app/globals.css` - Global `h1, h2` block stripped of Orbitron `font-family` + `text-transform: uppercase`; retains `letter-spacing: 0.01em`; `--font-heading` token and `.readme-h*` rules unchanged
- `src/components/layout/sidebar.tsx` - Wordmark `<span>` gained `font-[family-name:var(--font-heading)]`
- `src/components/providers/glow-provider.test.tsx` - New: 3 tests (light default for new devices, stored-preference preservation, explicit-override honored)

## Decisions Made
- Kept a subtle `letter-spacing: 0.01em` on the scoped `h1, h2` rule instead of deleting the block outright — headings resolve to `--font-sans` while retaining a light refinement.
- Used the Tailwind arbitrary utility `font-[family-name:var(--font-heading)]` (not an inline style) on the wordmark to match the codebase className idiom.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- The calmed-down visual baseline (Light default glow; sentence-case sans headings; Orbitron confined to the logo) is established for the rest of Phase 25 to be judged against.
- Human UAT still recommended to confirm the rendered typography (D2/D3 are `human_judgment: true`): fresh device reads as Light glow; page titles/section headings are Rajdhani sentence case; sidebar wordmark keeps the Orbitron pixel face; README headings unchanged.

## Self-Check: PASSED

- All 5 target files present on disk (glow-provider.tsx, layout.tsx, globals.css, sidebar.tsx, glow-provider.test.tsx).
- Both task commits verified in git history: `1b27def`, `98a4b67`.
- `npx vitest run src/components/providers/glow-provider.test.tsx` → 3/3 green; `npm run type-check` clean; `npm run build` succeeds.

---
*Phase: 25-repovault-improvements-see-docs-repository-design-improvemen*
*Completed: 2026-07-10*
