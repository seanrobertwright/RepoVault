# Phase 14: Login Screen Refactor - Context

**Gathered:** 2026-03-25
**Status:** Ready for planning

<domain>
## Phase Boundary

Restyle the login/auth page to match the TheGridCN design system and current app theming. Replace hardcoded `destructive` color tokens with theme-aware tokens, upgrade the layout to a split-panel design, add atmospheric visual effects (grid, particles, glow), and integrate a mini theme picker. No new auth functionality — this is purely a visual/UX refactor of the existing login page.

</domain>

<decisions>
## Implementation Decisions

### Visual Identity
- Replace all `destructive` color tokens with `--primary` (theme-aware) — login adapts to whichever theme is active
- Use the actual RepoVault SVG logo (`RepoVault-Transparent.svg`) instead of the inline database icon
- Logo should be large/hero-sized — dominant visual element on the hero panel
- Logo gets a glow halo in primary color + animated entrance (scale/fade in)
- Use the app's Orbitron/Rajdhani/Fira Code font stack (TheGridCN fonts), not generic `font-mono`
- Rich, atmospheric dark background with prominent ambient glow orbs in theme colors
- Background glow orbs should have subtle animation (slow drift/pulse) — explore TheGridCN website for available visual effects (backgrounds, animations, etc.)
- Add a subtle grid overlay AND floating particle/data-stream effects for cyberpunk feel
- Login card uses the app's glow intensity system (`--glow` / `--glow-muted`) respecting user preferences
- Overall aesthetic: Tron / cyberpunk — lean into neon-on-dark

### Theme Picker
- Mini theme picker on the login page — icon buttons (similar to sidebar glow selector style)
- Placed below the login card
- Clicking a theme shows the theme name briefly (subtle flash/toast) then switches
- Theme only — no glow intensity selector on login (that's a post-login setting)
- Reads from localStorage — new users get default theme, returning users see their last choice

### Layout & Composition
- Split layout: left panel (hero) + right panel (login form), 50/50 even split
- Left hero panel: large logo + tagline + feature bullets + atmospheric effects (grid/particles/glow concentrated here)
- Right login panel: login card with subtle glow bleed from left panel for continuity, but cleaner/less intense
- Mobile: collapse to login-only view (hide hero panel entirely, show just login card with small logo)

### Branding & Copy
- Keep existing tagline: "Your GitHub repository dashboard — organized, tracked, and searchable"
- Hero panel includes 2-3 short feature bullet points highlighting key features (AI Scout, Collections, Trending, etc.)
- Update the decorative "SYS::AUTH_GATE_v1" flavor text to something fresher/more thematic (keep the concept)
- Feature bullets should be concise and impactful

### Animation & Polish
- Cinematic entrance sequence (~2s total): background effects start first, then logo scales in with glow, then card slides up
- Particle effects are mouse-reactive — particles drift toward or away from cursor
- Theme name briefly flashes when switching themes via the picker

### Claude's Discretion
- Sign-in button style (filled vs outlined primary — pick what looks best with the layout)
- Security info treatment (scope details, OAuth badge — decide what's appropriate for the card)
- OAuth redirect loading state (button spinner vs page transition)
- Updated flavor text content (keep cyberpunk vibe, update from "SYS::AUTH_GATE_v1")
- Exact entrance animation timing and easing curves
- Feature bullet content and icon choices
- Particle effect density and behavior details
- How theme name flash is implemented (toast, label, etc.)

</decisions>

<specifics>
## Specific Ideas

- "Deeply explore the TheGridCN.com website for visual effects available (backgrounds, animations, etc.)" — research what TheGridCN offers for backgrounds, particles, grid overlays before implementing custom solutions
- Tron / cyberpunk aesthetic is the north star — neon-on-dark, grid lines, data streams, glow halos
- Theme picker buttons should be similar in style to the sidebar glow selector (compact icon buttons)
- Mobile breakpoint hides hero entirely — login card with small logo only, no hero content
- Logo glow halo + animated entrance = first thing the user sees in the cinematic sequence

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 14-login-screen-refactor*
*Context gathered: 2026-03-25*
