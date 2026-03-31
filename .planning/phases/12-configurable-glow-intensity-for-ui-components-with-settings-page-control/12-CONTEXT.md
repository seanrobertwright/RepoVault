# Phase 12: Configurable Glow Intensity - Context

**Gathered:** 2026-03-24
**Status:** Ready for planning

<domain>
## Phase Boundary

Add configurable glow intensity (Off / Light / Medium / Heavy) to all bordered/elevated UI components across the app. Controlled via a button row in the sidebar footer next to the theme switcher. Glow level affects resting state, hover state, and applies to both main content and sidebar elements.

</domain>

<decisions>
## Implementation Decisions

### Glow Coverage
- Glow applies to ALL bordered/elevated UI elements: cards, buttons, inputs, dropdowns, sidebar items, stat bar, dialogs — everything with a visible border or elevation
- Sidebar elements (active nav items, logo, user avatar border) also follow the glow level — fully immersive
- Hover states scale with glow level — Heavy hover is dramatic, Light hover is gentle, Off hover has no glow
- Hover adds a pulse animation on components (not resting state — pulse is hover-only)

### Level Behavior
- Exactly 4 levels: Off, Light, Medium, Heavy — matching TheGridCN reference
- Levels change box-shadow spread, blur radius, and opacity — static resting glow (no animation at rest)
- Hover pulse: only on hover, not at rest. Pulse intensity relative to glow level is Claude's discretion
- Default level for new users: Medium

### Settings Control
- Glow level selector lives in sidebar footer, next to the theme switcher dots
- Presented as a horizontal button row (Off / Light / Medium / Heavy) matching the TheGridCN screenshot style
- Label "Glow" displayed above the button row
- Active level button highlighted with glow border
- Changes take effect instantly — no save step, live preview as you click

### Persistence
- Stored in both localStorage AND database (UserSettings model)
- localStorage for instant load (no flash), DB as backup for new devices
- localStorage is source of truth — when localStorage and DB disagree, localStorage wins
- DB is populated on change (fire-and-forget PUT) and used to seed localStorage on first visit to a new device

### Claude's Discretion
- "Off" level border treatment: whether borders stay normal or become more muted
- Blocking script vs hydration-time application of glow level (same pattern decision as theme)
- Hover pulse intensity scaling relative to glow level
- Exact CSS variable values for each level's spread, blur, and opacity

</decisions>

<specifics>
## Specific Ideas

- TheGridCN reference screenshot shows the exact button row UI: Off / Light / Medium / Heavy with the active button having a glowing border
- The label style from the screenshot: "GLOW: LEVEL" in the TheGridCN component settings
- Glow should use the existing `--glow-muted` and `--glow` CSS variable pattern, extended to 4 tiers
- The existing theme switcher dots pattern in the sidebar footer is the placement reference

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 12-configurable-glow-intensity-for-ui-components-with-settings-page-control*
*Context gathered: 2026-03-24*
