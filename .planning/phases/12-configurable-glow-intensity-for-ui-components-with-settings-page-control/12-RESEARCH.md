# Phase 12: Configurable Glow Intensity - Research

**Researched:** 2026-03-24
**Domain:** CSS custom properties, box-shadow theming, localStorage persistence, Prisma schema migration
**Confidence:** HIGH

## Summary

Phase 12 adds a 4-level glow intensity control (Off / Light / Medium / Heavy) to all bordered/elevated UI elements. The existing codebase already uses `--glow` and `--glow-muted` CSS variables defined per-theme in `globals.css`, referenced via Tailwind arbitrary value syntax (`shadow-[var(--glow-muted)]`) across 24 files with 35 occurrences for box-shadow and 9 files with 11 occurrences for text-shadow. The architecture is straightforward: extend the 2-tier glow system to a 4-tier system controlled by a `data-glow` attribute on `<html>`, with a blocking script pattern identical to the existing theme system.

The theme system provides a proven pattern: a blocking `<script>` in `layout.tsx` reads localStorage and sets `data-theme` before paint, a React context provider syncs state, and a compact UI in the sidebar footer controls it. The glow system will follow this exact pattern. The UserSettings Prisma model needs a new `glowLevel` column (with migration), and the `/api/settings/sync` route needs to handle the new field.

**Primary recommendation:** Use CSS `data-glow` attribute selectors to override `--glow` and `--glow-muted` variables at the `:root` level, keeping the existing per-theme color definitions but scaling the spread/blur/opacity. This avoids touching 24+ component files -- components keep using `shadow-[var(--glow-muted)]` and `shadow-[var(--glow)]` unchanged.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- Glow applies to ALL bordered/elevated UI elements: cards, buttons, inputs, dropdowns, sidebar items, stat bar, dialogs
- Sidebar elements (active nav items, logo, user avatar border) also follow glow level
- Hover states scale with glow level; hover adds pulse animation (hover-only, not at rest)
- Exactly 4 levels: Off, Light, Medium, Heavy
- Levels change box-shadow spread, blur radius, and opacity -- static resting glow
- Default level for new users: Medium
- Glow level selector lives in sidebar footer, next to theme switcher dots
- Horizontal button row (Off / Light / Medium / Heavy) with "Glow" label above
- Active level button highlighted with glow border
- Changes take effect instantly -- no save step
- Stored in both localStorage AND database (UserSettings model)
- localStorage is source of truth; DB is backup for new devices
- DB populated on change (fire-and-forget PUT); seeds localStorage on first visit

### Claude's Discretion
- "Off" level border treatment: whether borders stay normal or become more muted
- Blocking script vs hydration-time application of glow level (same pattern decision as theme)
- Hover pulse intensity scaling relative to glow level
- Exact CSS variable values for each level's spread, blur, and opacity

### Deferred Ideas (OUT OF SCOPE)
None
</user_constraints>

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| CSS Custom Properties | native | Glow variable system | Already used for all glow values |
| Tailwind v4 arbitrary values | current | `shadow-[var(--glow)]` syntax | Already used across 24 files |
| Prisma | existing | UserSettings schema | Already has the model |
| Next.js blocking script | existing pattern | Flash prevention | Already used for theme |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| React Context | built-in | GlowProvider state management | Same pattern as ThemeProvider |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| CSS `data-glow` attribute | Tailwind classes per-component | Would require touching 24+ files and maintaining glow classes everywhere |
| React Context | Zustand store | Overkill -- theme uses Context and works fine; no shared state beyond the provider |

## Architecture Patterns

### Current Glow Variable Structure (per theme)

Each of the 6 themes defines two glow variables with the theme's primary color:
```css
/* Example: Tron theme */
--glow: 0 0 20px oklch(0.75 0.18 195 / 0.4);        /* hover glow */
--glow-muted: 0 0 10px oklch(0.75 0.18 195 / 0.2);   /* resting glow */
```

Pattern: `0 0 [blur]px oklch([L] [C] [H] / [opacity])`
- `--glow`: 20px blur, 0.4 opacity
- `--glow-muted`: 10px blur, 0.2 opacity

### Recommended: Multi-tier Override with data-glow attribute

Instead of redefining glow per-theme-per-level (6 themes x 4 levels = 24 blocks), use CSS custom property composition. Each theme defines the glow *color* with full opacity, then the glow level controls the *intensity* parameters.

**New variable structure:**
```css
/* Each theme defines the glow color (no spread/blur/opacity) */
[data-theme="tron"] {
  --glow-color: oklch(0.75 0.18 195);
  /* existing --glow and --glow-muted remain as computed values */
}

/* Glow level overrides intensity */
[data-glow="off"] {
  --glow: none;
  --glow-muted: none;
}
[data-glow="light"] {
  --glow: 0 0 12px oklch(from var(--glow-color) l c h / 0.25);
  --glow-muted: 0 0 6px oklch(from var(--glow-color) l c h / 0.12);
}
[data-glow="medium"] {
  --glow: 0 0 20px oklch(from var(--glow-color) l c h / 0.4);
  --glow-muted: 0 0 10px oklch(from var(--glow-color) l c h / 0.2);
}
[data-glow="heavy"] {
  --glow: 0 0 30px oklch(from var(--glow-color) l c h / 0.55);
  --glow-muted: 0 0 16px oklch(from var(--glow-color) l c h / 0.35);
}
```

**Why this works:** The `data-glow` attribute on `<html>` overrides `--glow` and `--glow-muted` globally, so all 35+ existing `shadow-[var(--glow-muted)]` and `shadow-[var(--glow)]` references in components automatically respect the level. Zero component file changes for the base glow behavior.

**Key requirement:** Each theme must define `--glow-color` as a bare oklch color so the `data-glow` selectors can use `oklch(from var(--glow-color) l c h / opacity)` relative color syntax. This is already the pattern used throughout the codebase (confirmed by MEMORY.md feedback on oklch relative color syntax).

### Blocking Script Pattern (from layout.tsx)

Current theme blocking script:
```js
try{document.documentElement.dataset.theme=localStorage.getItem('thegridcn-theme')||'tron'}catch(e){}
```

Glow blocking script (append to same script tag):
```js
try{document.documentElement.dataset.glow=localStorage.getItem('thegridcn-glow')||'medium'}catch(e){}
```

**Recommendation: Use blocking script.** The theme already uses this pattern. Without it, users would see a flash of default glow on every page load. The script is tiny and synchronous.

### GlowProvider Pattern

Follow the ThemeProvider pattern exactly:
```
src/components/providers/glow-provider.tsx
```

- createContext with glowLevel + setGlowLevel
- useState initialized to default ("medium")
- useEffect reads localStorage on mount, sets data-glow attribute
- setGlowLevel updates state, localStorage, data-glow attribute, and fires fire-and-forget DB save

### Sidebar Footer Layout

Current sidebar footer structure:
```
SidebarFooter
  div.px-2.pb-1 (when not collapsed)
    ThemeSwitcher (horizontal dots)
  SidebarMenu
    User session dropdown
```

New structure:
```
SidebarFooter
  div.px-2.pb-1 (when not collapsed)
    ThemeSwitcher (horizontal dots)
    GlowSelector (horizontal button row)
  SidebarMenu
    User session dropdown
```

### Hover Pulse Animation

No existing pulse keyframe exists in the codebase. Need to add one to globals.css:

```css
@keyframes glow-pulse {
  0%, 100% { box-shadow: var(--glow); }
  50% { box-shadow: var(--glow-pulse-peak); }
}
```

Each glow level defines `--glow-pulse-peak` with higher intensity than the resting `--glow`. Components that want hover pulse use a utility class or Tailwind arbitrary.

**Pulse intensity recommendation per level:**
- Off: no pulse (no hover glow at all)
- Light: subtle -- 1.5x resting glow blur/opacity
- Medium: moderate -- 1.8x resting glow blur/opacity
- Heavy: dramatic -- 2.2x resting glow blur/opacity

### Schema Migration

Add `glowLevel` to UserSettings:
```prisma
model UserSettings {
  id           String    @id @default(cuid())
  userId       String    @unique
  syncInterval Int       @default(86400000)
  glowLevel    String    @default("medium")
  lastSyncedAt DateTime?
  user         User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  updatedAt    DateTime  @updatedAt
}
```

Migration: `npx prisma migrate dev --name add-glow-level`

### API Route Changes

Extend `/api/settings/sync` route to handle `glowLevel` field in both GET and PUT, following the same upsert pattern.

### Component File Changes Summary

| Category | Files | Change Required |
|----------|-------|-----------------|
| CSS variables | `globals.css` (1 file) | Add `--glow-color` per theme, add `[data-glow]` selectors, add pulse keyframe |
| Blocking script | `layout.tsx` (1 file) | Add glow localStorage read to existing script |
| Provider | New `glow-provider.tsx` (1 file) | Create, following ThemeProvider pattern |
| Layout wrapping | `layout.tsx` (1 file) | Wrap children in GlowProvider |
| Sidebar UI | `sidebar.tsx` (1 file) | Add GlowSelector below ThemeSwitcher |
| New component | `glow-selector.tsx` (1 file) | Button row UI |
| Prisma schema | `schema.prisma` (1 file) | Add glowLevel column |
| API route | `route.ts` (1 file) | Handle glowLevel in GET/PUT |
| Settings page | `settings-client.tsx` (1 file) | Add glow section with GlowSelectorFull |
| **Component glow** | **0 files** | **Existing shadow-[var(--glow)] references auto-update** |

Total: ~8-9 files modified, 2 new files created. Zero component glow changes needed.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Flash prevention | Custom hydration check | Blocking `<script>` in `<head>` | Proven pattern already in use for themes |
| State management | Custom event bus | React Context (same as ThemeProvider) | Simple, proven, consistent with codebase |
| CSS variable scoping | Per-component glow classes | `data-glow` attribute on `<html>` | Eliminates touching 24+ files |
| oklch color manipulation | Manual color math | `oklch(from var(...) l c h / opacity)` relative syntax | Browser-native, already used in codebase |

**Key insight:** The entire glow system can be implemented by changing CSS variables at the root level. The existing components already reference `--glow` and `--glow-muted` -- they don't need to know about glow levels at all.

## Common Pitfalls

### Pitfall 1: CSS Specificity with data-glow and data-theme
**What goes wrong:** If `[data-glow]` selectors and `[data-theme]` selectors both define `--glow`, the last one in source order wins.
**Why it happens:** Both selectors target the same element (`<html>`) with equal specificity.
**How to avoid:** Place `[data-glow]` rules AFTER `[data-theme]` rules in `globals.css`. The glow level override must come after theme definitions so it wins. Alternatively, use `[data-theme][data-glow="off"]` compound selectors for guaranteed override specificity.
**Warning signs:** Glow doesn't change when clicking level buttons, or theme change resets glow.

### Pitfall 2: text-shadow Uses Glow Variables Too
**What goes wrong:** 11 occurrences use `textShadow: "var(--glow-muted)"` for heading glow effects. Setting `--glow-muted: none` for "Off" level would break text-shadow (which expects a shadow value, not `none`).
**Why it happens:** `text-shadow: none` is valid CSS, but worth verifying behavior is acceptable.
**How to avoid:** Use `0 0 0 transparent` instead of `none` for the Off level, which works for both box-shadow and text-shadow. Or verify that `none` works for text-shadow in all browsers.
**Warning signs:** Text headings look broken when glow is set to Off.

### Pitfall 3: Forgetting the Blocking Script
**What goes wrong:** Page loads with default Medium glow, then snaps to user's selected level after hydration.
**Why it happens:** React provider only runs after hydration; CSS needs the data-glow attribute before first paint.
**How to avoid:** Add glow to the same blocking script that handles theme.
**Warning signs:** Brief glow flash on page navigation or refresh.

### Pitfall 4: localStorage Key Collision
**What goes wrong:** Using a generic key like "glow" that might collide with other apps on the same domain.
**How to avoid:** Use `thegridcn-glow` to match the existing `thegridcn-theme` key pattern.

### Pitfall 5: Sidebar Collapsed State
**What goes wrong:** Glow selector renders in collapsed sidebar, breaking layout.
**Why it happens:** Theme switcher is already conditionally hidden with `{!isCollapsed && ...}`.
**How to avoid:** Wrap glow selector in the same conditional. It's already in the same container div.

### Pitfall 6: DB Migration on Existing Data
**What goes wrong:** Existing UserSettings rows don't have glowLevel, causing query errors.
**How to avoid:** Prisma `@default("medium")` handles this. The migration adds the column with a default value. Existing rows get "medium" automatically.

## Code Examples

### CSS Variable Override Pattern (verified from existing globals.css)
```css
/* Source: Current pattern in globals.css lines 33-34 */
/* Current per-theme glow definition */
[data-theme="tron"] {
  --glow-color: oklch(0.75 0.18 195);
  --glow: 0 0 20px oklch(0.75 0.18 195 / 0.4);
  --glow-muted: 0 0 10px oklch(0.75 0.18 195 / 0.2);
}

/* Glow level overrides (placed AFTER all theme blocks) */
[data-glow="off"] {
  --glow: 0 0 0 transparent;
  --glow-muted: 0 0 0 transparent;
}
```

### Blocking Script Pattern (verified from layout.tsx line 43-47)
```js
// Current script:
try{document.documentElement.dataset.theme=localStorage.getItem('thegridcn-theme')||'tron'}catch(e){}

// Extended with glow:
try{var d=document.documentElement.dataset;d.theme=localStorage.getItem('thegridcn-theme')||'tron';d.glow=localStorage.getItem('thegridcn-glow')||'medium'}catch(e){}
```

### ThemeProvider Pattern (verified from theme-provider.tsx)
```typescript
// Source: src/components/providers/theme-provider.tsx
// GlowProvider follows identical pattern:
// - createContext + useState + useEffect(localStorage) + useCallback(setGlowLevel)
// - setGlowLevel: update state, localStorage, data-glow attribute, fire-and-forget API call
```

### Sidebar Footer Integration (verified from sidebar.tsx lines 382-388)
```tsx
// Current:
{!isCollapsed && (
  <div className="px-2 pb-1">
    <ThemeSwitcher />
  </div>
)}

// New:
{!isCollapsed && (
  <div className="px-2 pb-1 flex flex-col gap-2">
    <ThemeSwitcher />
    <GlowSelector />
  </div>
)}
```

### Component Usage Pattern (no changes needed)
```tsx
// Source: src/components/dashboard/repo-card.tsx line 43
// This existing code automatically respects glow level via CSS variable:
"shadow-[var(--glow-muted)] hover:shadow-[var(--glow)]"
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Hardcoded glow values | CSS variables `--glow` / `--glow-muted` | Phase 10 | Theme-aware glow |
| 2-tier glow (muted/full) | 4-tier configurable glow | Phase 12 (this phase) | User control |

**Current state:**
- 6 themes, each defining `--glow` and `--glow-muted` with theme-specific oklch colors
- 35 box-shadow references and 11 text-shadow references across 24+ files
- No existing glow level configuration
- No existing `data-glow` attribute or glow provider

## Open Questions

1. **"Off" level border treatment**
   - What we know: When glow is Off, `--glow` and `--glow-muted` become transparent/none
   - What's unclear: Should borders also become more muted, or stay at their current opacity?
   - Recommendation: Keep borders as-is. "Off" means no glow shadow, not invisible borders. Borders are controlled by `--border` and border-color classes, separate from glow. Changing borders would require touching component files.

2. **Hover pulse on existing components**
   - What we know: 35 existing glow references use inline Tailwind arbitrary syntax
   - What's unclear: How to add hover pulse without modifying each of those 35 references
   - Recommendation: Define the pulse via a CSS rule targeting `[data-glow]:not([data-glow="off"]) .neon-card:hover` or similar broad selector. For components not using `.neon-card`, consider a new utility class `.glow-pulse` that components opt into, OR use a broader CSS selector that targets any element with a `shadow-[var(--glow)]` class on hover. The cleanest approach may be accepting that pulse is an enhancement added to key components (cards, buttons) rather than every single glow reference.

3. **Relative color syntax browser support**
   - What we know: `oklch(from var(...) l c h / opacity)` is already used extensively in this codebase
   - What's unclear: N/A -- the codebase already depends on this syntax
   - Recommendation: No concern. If it works for themes, it works for glow levels.

## Sources

### Primary (HIGH confidence)
- `src/app/globals.css` -- All 6 theme definitions with `--glow` and `--glow-muted` values
- `src/app/layout.tsx` -- Blocking script pattern for theme flash prevention
- `src/components/providers/theme-provider.tsx` -- Provider pattern for glow provider
- `src/components/layout/sidebar.tsx` -- Sidebar footer structure for glow selector placement
- `src/components/layout/theme-switcher.tsx` -- UI pattern for compact sidebar control
- `prisma/schema.prisma` -- UserSettings model structure
- `src/app/api/settings/sync/route.ts` -- Settings API upsert pattern

### Secondary (MEDIUM confidence)
- Grep results across 24 files -- Glow usage patterns (35 box-shadow + 11 text-shadow references)

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH -- entirely based on existing codebase patterns
- Architecture: HIGH -- CSS custom property override via data attributes is the established pattern
- Pitfalls: HIGH -- identified from direct code analysis, not speculation

**Research date:** 2026-03-24
**Valid until:** 2026-04-24 (stable -- CSS patterns don't change fast)
