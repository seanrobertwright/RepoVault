# Phase 14: Login Screen Refactor - Research

**Researched:** 2026-03-25
**Domain:** Login page visual redesign using TheGridCN design system
**Confidence:** HIGH

## Summary

This phase is a visual-only refactor of the existing login page (`src/app/login/page.tsx`) to align it with the TheGridCN design system. The current page is a simple centered layout with hardcoded `destructive` color tokens and a generic database icon. It needs to become a cinematic, split-panel login experience with atmospheric effects, theme awareness, and the actual RepoVault SVG logo.

The existing infrastructure is solid: ThemeProvider and GlowProvider already wrap the login page via the root layout, the theme system uses `data-theme` attributes on `<html>` with localStorage persistence, and CSS custom properties (`--primary`, `--glow`, `--glow-muted`, `--glow-color`) are available. TheGridCN's upstream repo provides several directly reusable components for atmospheric effects (CircuitBackground, GridScanOverlay, HUDCornerFrame), but they use `style jsx` which needs conversion to CSS modules or inline styles for this project. Particle effects will require a custom lightweight Canvas implementation since no particle library is currently installed.

**Primary recommendation:** Build the login page as a client component with a split-panel layout, adapting TheGridCN's CircuitBackground and GridScanOverlay patterns into custom CSS-based effects, and implementing a lightweight Canvas particle system with mouse interactivity -- all using the existing `--primary` / `--glow` CSS variable system for automatic theme awareness.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- Replace all `destructive` color tokens with `--primary` (theme-aware)
- Use actual RepoVault SVG logo (`RepoVault-Transparent.svg`) instead of inline database icon
- Logo should be large/hero-sized with glow halo in primary color + animated entrance (scale/fade in)
- Use Orbitron/Rajdhani/Fira Code font stack (TheGridCN fonts), not generic `font-mono`
- Rich, atmospheric dark background with prominent ambient glow orbs in theme colors
- Background glow orbs with subtle animation (slow drift/pulse)
- Grid overlay AND floating particle/data-stream effects for cyberpunk feel
- Login card uses app's glow intensity system (`--glow` / `--glow-muted`)
- Mini theme picker below login card (icon buttons, similar to sidebar glow selector style)
- Theme picker reads from localStorage; clicking shows theme name briefly then switches
- Theme only on login -- no glow intensity selector
- Split layout: left panel (hero) + right panel (login form), 50/50 even split
- Left hero: large logo + tagline + feature bullets + atmospheric effects
- Right login: login card with subtle glow bleed, cleaner/less intense
- Mobile: collapse to login-only view (hide hero entirely, show just login card with small logo)
- Keep existing tagline
- Hero panel includes 2-3 feature bullet points
- Update "SYS::AUTH_GATE_v1" flavor text to something fresher
- Cinematic entrance sequence (~2s total): background first, then logo scales in, then card slides up
- Particle effects are mouse-reactive
- Tron / cyberpunk aesthetic: neon-on-dark

### Claude's Discretion
- Sign-in button style (filled vs outlined primary)
- Security info treatment (scope details, OAuth badge)
- OAuth redirect loading state
- Updated flavor text content
- Exact entrance animation timing and easing curves
- Feature bullet content and icon choices
- Particle effect density and behavior details
- How theme name flash is implemented

### Deferred Ideas (OUT OF SCOPE)
None
</user_constraints>

## Standard Stack

### Core (Already Installed)
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Next.js | 16.1.6 | App framework, server/client components | Already in use |
| React | 19.2.3 | UI rendering | Already in use |
| Tailwind CSS | 4.2.1 | Utility-first styling (v4 CSS-based config) | Already in use |
| tw-animate-css | 1.4.0 | Animation utilities for Tailwind | Already in use |

### Supporting (Already Available)
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| ThemeProvider | internal | Theme switching via `data-theme` attr + localStorage | Theme picker integration |
| GlowProvider | internal | Glow intensity via `data-glow` attr + localStorage | Login card glow effects |
| ThemeSwitcher | internal | Compact color-dot theme buttons | Base for mini theme picker |

### No New Dependencies Needed
The particle system should be built as a custom Canvas component using `requestAnimationFrame` and `useRef`. This avoids adding tsparticles (~50KB+ gzipped) for a single page's decorative effect. The grid overlay and circuit background effects can be achieved with pure CSS (gradients, SVG patterns) following TheGridCN's patterns.

| Instead of | Could Use | Why Not |
|------------|-----------|---------|
| tsparticles | Custom Canvas | Single-page use, ~50KB savings, full control over aesthetic |
| framer-motion | CSS keyframes + tw-animate-css | Already have tw-animate-css; CSS animations sufficient for entrance sequence |
| Three.js Grid3D | CSS grid pattern | No 3D needed; CSS grid overlay matches TheGridCN's GridScanOverlay approach |

## Architecture Patterns

### Recommended Project Structure
```
src/
├── app/login/
│   └── page.tsx                    # Server component (auth check + redirect only)
├── components/login/
│   ├── login-page.tsx              # Client component - main layout orchestrator
│   ├── hero-panel.tsx              # Left panel: logo, tagline, bullets, effects
│   ├── login-panel.tsx             # Right panel: login card + theme picker
│   ├── login-card.tsx              # The actual login form card
│   ├── login-theme-picker.tsx      # Mini theme picker with name flash
│   ├── particle-field.tsx          # Canvas-based particle system (client)
│   ├── grid-overlay.tsx            # CSS grid + scanline overlay
│   └── login-entrance.tsx          # Entrance animation orchestrator wrapper
├── components/auth/
│   └── login-button.tsx            # Existing - UPDATE to use --primary tokens
```

### Pattern 1: Server/Client Split for Auth + Visual
**What:** Keep the server component thin (auth check only), delegate all visual rendering to a client component.
**When to use:** Login page needs `await auth()` (server) but also needs `useTheme()`, Canvas refs, and animation state (client).
**Example:**
```typescript
// src/app/login/page.tsx (server component - minimal)
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { LoginPage } from "@/components/login/login-page";

export default async function LoginRoute() {
  const session = await auth();
  if (session) redirect("/");
  return <LoginPage />;
}
```

### Pattern 2: Theme-Aware CSS Variables for All Colors
**What:** Use `var(--primary)`, `var(--glow)`, `var(--glow-muted)`, `var(--glow-color)` everywhere instead of hardcoded colors. This makes the login page automatically adapt when themes switch.
**When to use:** Every color reference on the login page.
**Example:**
```typescript
// Theme-aware glow orb (replaces hardcoded bg-destructive//5)
<div className="absolute -left-40 top-1/4 h-80 w-80 rounded-full blur-[120px]"
  style={{ backgroundColor: 'oklch(from var(--primary) l c h / 0.08)' }}
/>

// Theme-aware border (replaces border-destructive/20)
<div className="border rounded-xl p-8"
  style={{ borderColor: 'oklch(from var(--primary) l c h / 0.2)' }}
/>
```

### Pattern 3: Canvas Particle System with Mouse Interaction
**What:** A `<canvas>` element managed via `useRef` + `useEffect` + `requestAnimationFrame` that renders floating particles which respond to mouse position.
**When to use:** The hero panel's atmospheric particle effect.
**Example:**
```typescript
// Particle field using CSS variable for color
"use client";
import { useRef, useEffect } from "react";

export function ParticleField() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mouseRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Read theme color from CSS variable
    const style = getComputedStyle(document.documentElement);
    const glowColor = style.getPropertyValue("--glow-color").trim();

    // Create particles, animate with requestAnimationFrame
    // Mouse interaction: particles drift away from cursor position
    // ...
    return () => { /* cleanup animation frame */ };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0"
      onMouseMove={(e) => {
        mouseRef.current = { x: e.clientX, y: e.clientY };
      }}
    />
  );
}
```

### Pattern 4: Staggered Entrance Animation with CSS
**What:** Orchestrate a cinematic entrance using CSS animation delays. Background effects start immediately, logo fades in after ~0.3s, card slides up after ~1s.
**When to use:** The ~2s cinematic entrance sequence.
**Example:**
```css
/* Entrance animation classes */
.login-entrance-bg { animation: fadeIn 0.5s ease-out forwards; }
.login-entrance-logo { animation: scaleIn 0.6s ease-out 0.3s both; }
.login-entrance-card { animation: slideUp 0.5s ease-out 1.0s both; }

@keyframes scaleIn {
  from { opacity: 0; transform: scale(0.8); }
  to { opacity: 1; transform: scale(1); }
}
@keyframes slideUp {
  from { opacity: 0; transform: translateY(20px); }
  to { opacity: 1; transform: translateY(0); }
}
```

### Pattern 5: Grid Overlay with Pure CSS
**What:** Replicate TheGridCN's GridScanOverlay using CSS background gradients -- no SVG or Canvas needed.
**When to use:** The subtle grid pattern on the hero panel.
**Example (adapted from TheGridCN source):**
```typescript
// Grid overlay using CSS gradients with theme variables
<div className="pointer-events-none absolute inset-0 overflow-hidden">
  {/* Scanlines */}
  <div className="absolute inset-0 opacity-[0.03]"
    style={{
      backgroundImage: "repeating-linear-gradient(0deg, var(--primary), var(--primary) 1px, transparent 1px, transparent 3px)",
    }}
  />
  {/* Grid */}
  <div className="absolute inset-0 opacity-[0.04]"
    style={{
      backgroundImage: "linear-gradient(var(--primary) 1px, transparent 1px), linear-gradient(90deg, var(--primary) 1px, transparent 1px)",
      backgroundSize: "80px 80px",
    }}
  />
</div>
```

### Anti-Patterns to Avoid
- **Hardcoded colors:** Never use `text-destructive`, `border-destructive/X`, or hex/oklch literals for theme colors. Always use `--primary`, `--glow`, `--glow-muted` variables.
- **Inline `style jsx`:** TheGridCN source uses `style jsx` (Next.js CSS-in-JS). This project does NOT use styled-jsx. Convert all `style jsx` to standard CSS (in globals.css) or inline `style={}` attributes.
- **Heavy animation libraries for simple effects:** Don't add framer-motion or GSAP. CSS keyframes + tw-animate-css are sufficient for the entrance sequence.
- **Reading theme color at render time for Canvas:** Read `--glow-color` inside `useEffect`, not during render. Also re-read when theme changes (observe `data-theme` attribute via MutationObserver).

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Theme switching | Custom theme state | `useTheme()` from ThemeProvider | Already handles localStorage, data-attr, state sync |
| Glow intensity | Custom glow CSS | `--glow` / `--glow-muted` CSS vars | Already tiered by data-glow attribute |
| Theme picker dots | New picker from scratch | Adapt existing `ThemeSwitcher` component | Same compact dot style; add name flash on top |
| Grid pattern | Custom SVG generator | CSS background gradients (per GridScanOverlay) | Pure CSS, no DOM overhead, theme-aware via var() |
| Circuit pattern | Complex custom SVG | Adapt TheGridCN's CircuitBackground SVG pattern | Proven pattern, uses `currentColor` + `text-primary` |

**Key insight:** TheGridCN components in the upstream repo are source-available patterns meant to be copied and adapted. They are NOT installable npm packages for this project. Copy the pattern, convert `style jsx` to standard CSS, and wire up to existing providers.

## Common Pitfalls

### Pitfall 1: Canvas Not Responding to Theme Changes
**What goes wrong:** Particles render in the initial theme color and never update when the user switches themes via the picker.
**Why it happens:** Canvas reads `--glow-color` once in useEffect mount, but CSS variable changes don't trigger React re-renders.
**How to avoid:** Use a `MutationObserver` on `document.documentElement` watching for `data-theme` attribute changes, then re-read `--glow-color` and update particle colors.
**Warning signs:** Particles stay cyan after switching to Ares (red) theme.

### Pitfall 2: oklch Relative Color Syntax in Inline Styles
**What goes wrong:** Using `oklch(from var(--primary) l c h / 0.2)` in Tailwind utility classes fails.
**Why it happens:** Tailwind v4 can parse some oklch in `@theme`, but arbitrary values with `from var()` relative color syntax may not work in class-based utilities.
**How to avoid:** Use inline `style={{ backgroundColor: 'oklch(from var(--primary) l c h / 0.08)' }}` for relative color expressions. Standard Tailwind color utilities (`bg-primary`, `text-primary`, `border-primary/20`) work fine for simple cases.
**Warning signs:** Build errors or missing styles when using complex oklch in square bracket Tailwind classes.

### Pitfall 3: Login Page Server Component Restrictions
**What goes wrong:** Adding `useTheme()`, `useRef()`, or event handlers directly in `page.tsx` fails.
**Why it happens:** `src/app/login/page.tsx` is currently a server component (uses `await auth()`). Client hooks cannot be used in server components.
**How to avoid:** Keep `page.tsx` as a thin server wrapper that only does auth check + redirect. Move ALL visual rendering into a `"use client"` component tree.
**Warning signs:** "useState/useRef/useEffect is not allowed in Server Components" errors.

### Pitfall 4: SVG Logo Sizing Issues
**What goes wrong:** The RepoVault SVG renders at its intrinsic size or doesn't scale properly.
**Why it happens:** The SVG file is 53K+ tokens (complex vector), likely with a fixed viewBox. Using `<img>` without explicit width/height constraints leads to unexpected sizing.
**How to avoid:** Use `<img>` tag with explicit `className="h-32 w-auto"` (or similar) and CSS `max-width` constraints. Alternatively use Next.js `<Image>` component for optimization. Add the glow halo via a CSS filter or box-shadow on the image wrapper, not on the SVG itself.
**Warning signs:** Logo overflows container or appears tiny.

### Pitfall 5: Mobile Layout Breaking
**What goes wrong:** Split panel renders on mobile, creating a cramped unusable layout.
**Why it happens:** Not applying responsive breakpoints to hide the hero panel.
**How to avoid:** Use `hidden lg:flex` for the hero panel and `flex lg:w-1/2` for the login panel. On mobile, the login panel takes full width with a smaller logo.
**Warning signs:** Horizontal scroll on mobile, text too small, login card partially hidden.

### Pitfall 6: Animation Performance on Low-End Devices
**What goes wrong:** Particle canvas + glow orb animations + grid overlay cause frame drops.
**Why it happens:** Multiple animated layers compositing together.
**How to avoid:** Keep particle count low (~30-50), use `will-change: transform` on animated glow orbs, check `prefers-reduced-motion` media query and disable animations when set. Use `opacity` and `transform` only for CSS animations (GPU-composited properties).
**Warning signs:** Janky scrolling, high CPU usage on login page.

### Pitfall 7: GlowProvider Sync API Call on Login Page
**What goes wrong:** GlowProvider's `useEffect` calls `/api/settings/sync` on mount when no localStorage value exists. On the login page, the user is not authenticated, so this API call may fail or return unexpected data.
**Why it happens:** GlowProvider was designed for authenticated pages.
**How to avoid:** This is likely fine -- the API call is fire-and-forget with `.catch(() => {})`. The glow level will default to "medium" when not authenticated. No action needed, but be aware of it.
**Warning signs:** Console 401/403 errors from `/api/settings/sync` on the login page.

## Code Examples

### Existing Theme Switcher (for adaptation to login picker)
```typescript
// From src/components/layout/theme-switcher.tsx
// Compact color-dot buttons with glow on active
{THEMES.map((t) => (
  <button
    key={t.id}
    onClick={() => setTheme(t.id)}
    className={cn(
      "size-4 rounded-full transition-all duration-200 hover:scale-110",
      theme === t.id && "ring-2 ring-offset-1 ring-offset-background scale-110"
    )}
    style={{
      backgroundColor: t.color,
      ...(theme === t.id ? { boxShadow: `0 0 8px ${t.color}` } : {}),
    }}
  />
))}
```

### Theme Variables Available (from globals.css)
```css
/* All themes provide these variables: */
--primary          /* Main theme color */
--primary-foreground
--background       /* Dark background */
--foreground       /* Light text */
--card             /* Card background (slightly lighter than bg) */
--secondary        /* Secondary background */
--muted-foreground /* Subdued text */
--border           /* Border color */
--ring             /* Focus ring color (= primary) */
--glow             /* Box-shadow glow at current intensity */
--glow-muted       /* Subdued glow at current intensity */
--glow-color       /* Raw glow color (no shadow syntax) */
--glow-pulse-peak  /* Peak glow for pulse animation */
```

### Font Classes Available (from @theme inline)
```css
--font-sans: var(--font-rajdhani)    /* Body text - use font-sans */
--font-mono: var(--font-fira-code)   /* Code/mono text - use font-mono */
--font-heading: var(--font-orbitron) /* Headings - use font-heading */
```
In Tailwind: `font-sans` (Rajdhani), `font-mono` (Fira Code), `font-heading` (Orbitron).
Note: `h1, h2` already get Orbitron via global CSS rule.

### Existing neon-card Class
```css
.neon-card {
  border: 1px solid oklch(from var(--primary) l c h / 0.2);
  border-radius: 0.75rem;
  transition: border-color 0.3s ease, box-shadow 0.3s ease;
}
.neon-card:hover {
  border-color: oklch(from var(--primary) l c h / 0.5);
  box-shadow: var(--glow-muted);
}
```

### TheGridCN GridScanOverlay Pattern (adapted, no style-jsx)
```typescript
// Pure CSS grid + scanline overlay -- theme-aware via var(--primary)
export function GridOverlay({ className }: { className?: string }) {
  return (
    <div className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}>
      {/* Horizontal scanlines */}
      <div className="absolute inset-0 opacity-[0.03]"
        style={{
          backgroundImage: "repeating-linear-gradient(0deg, var(--primary), var(--primary) 1px, transparent 1px, transparent 3px)",
        }}
      />
      {/* Grid cells */}
      <div className="absolute inset-0 opacity-[0.04]"
        style={{
          backgroundImage: "linear-gradient(var(--primary) 1px, transparent 1px), linear-gradient(90deg, var(--primary) 1px, transparent 1px)",
          backgroundSize: "80px 80px",
        }}
      />
    </div>
  );
}
```

### TheGridCN HUDCornerFrame Pattern
```typescript
// HUD corner decoration -- pure CSS borders
export function HUDCornerFrame({ position, size = 40 }: {
  position: "top-left" | "top-right" | "bottom-left" | "bottom-right";
  size?: number;
}) {
  const borders = {
    "top-left": "border-l-2 border-t-2 top-0 left-0",
    "top-right": "border-r-2 border-t-2 top-0 right-0",
    "bottom-left": "border-l-2 border-b-2 bottom-0 left-0",
    "bottom-right": "border-r-2 border-b-2 bottom-0 right-0",
  };
  return (
    <div
      className={`pointer-events-none absolute border-primary/60 ${borders[position]}`}
      style={{ width: size, height: size }}
    />
  );
}
```

## State of the Art

| Old Approach (Current Login) | Current Approach (Phase 14) | Impact |
|------------------------------|----------------------------|--------|
| Hardcoded `destructive` tokens | Theme-aware `--primary` variables | Login adapts to all 6 themes |
| Inline database SVG icon | Actual RepoVault-Transparent.svg logo | Brand consistency |
| Generic `font-mono` | Orbitron/Rajdhani/Fira Code stack | Matches app typography |
| Centered single-column | Split-panel hero + login | Professional, cinematic feel |
| Static background | Animated particles + grid + glow orbs | Atmospheric cyberpunk aesthetic |
| No theme choice pre-login | Mini theme picker | Returning users see their preference |

## Open Questions

1. **Canvas pointer-events on hero panel**
   - What we know: The particle canvas needs to capture mouse events for interactivity, but it overlays other content (logo, text, bullets).
   - What's unclear: Should the canvas capture events and let content be non-interactive, or should content be interactive with canvas as `pointer-events-none` but listening to document-level mouse events?
   - Recommendation: Make canvas `pointer-events-none` and use a document-level `mousemove` listener (via `useEffect`) to track cursor position. This keeps hero text/links interactive.

2. **Theme name flash implementation**
   - What we know: When switching themes, the name should briefly flash. Options: inline label that fades, toast notification, or tooltip.
   - What's unclear: Best UX approach for the login context.
   - Recommendation: Use a small inline label below the theme dots that shows the theme name with a fade-in/out animation (CSS only, no toast infrastructure needed).

3. **RepoVault SVG optimization**
   - What we know: The SVG is 53K+ tokens (very large/complex vector).
   - What's unclear: Whether it renders well at hero sizes or needs optimization.
   - Recommendation: Use `<img src="/RepoVault-Transparent.svg">` (or Next.js Image) which loads it as an external resource, not inline. Apply glow via CSS filter (`drop-shadow`) on the `<img>` wrapper.

## Sources

### Primary (HIGH confidence)
- `src/app/login/page.tsx` - Current login page implementation (87 lines)
- `src/components/auth/login-button.tsx` - Current login button with destructive tokens
- `src/components/providers/theme-provider.tsx` - ThemeProvider, THEMES array, useTheme hook
- `src/components/providers/glow-provider.tsx` - GlowProvider, GLOW_LEVELS, useGlow hook
- `src/components/layout/theme-switcher.tsx` - ThemeSwitcher (compact dots), ThemeSwitcherFull
- `src/components/layout/glow-selector.tsx` - GlowSelector (compact buttons)
- `src/app/globals.css` - Full theme system, glow levels, neon-card, font config
- `src/app/layout.tsx` - Root layout with all providers wrapping children
- `public/RepoVault-Transparent.svg` - Logo file exists

### Secondary (HIGH confidence - upstream source code)
- [TheGridCN CircuitBackground](https://github.com/educlopez/thegridcn-ui) - SVG pattern with animated circuit lines (`circuit-background.tsx`)
- [TheGridCN GridScanOverlay](https://github.com/educlopez/thegridcn-ui) - CSS gradient scanlines + grid + moving scan line (`grid-scan-overlay.tsx`)
- [TheGridCN GlowContainer](https://github.com/educlopez/thegridcn-ui) - Wrapper with glow intensity levels (`glow-container.tsx`)
- [TheGridCN HUDCornerFrame](https://github.com/educlopez/thegridcn-ui) - Corner border decorations (`hud-corner-frame.tsx`)
- [TheGridCN DataStream](https://github.com/educlopez/thegridcn-ui) - Staggered entry log with scanline overlay (`data-stream.tsx`)

### Tertiary (MEDIUM confidence)
- [Canvas particle implementations](https://medium.com/@ignatovich.dm/creating-interactive-animations-with-canvas-and-react-7c4e85eb7bce) - Custom React Canvas particle patterns
- [shadcn.io Particles component](https://www.shadcn.io/background/particles) - Reference implementation for mouse-reactive particles
- [tsParticles docs](https://particles.js.org/) - Evaluated but rejected (too heavy for single-page use)

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - All existing, verified from package.json and source code
- Architecture: HIGH - Server/client split pattern well-established in this codebase
- Pitfalls: HIGH - Identified from direct code analysis of existing providers and CSS system
- TheGridCN patterns: HIGH - Source code fetched directly from GitHub repo
- Particle implementation: MEDIUM - Custom Canvas approach is well-documented but implementation details are project-specific

**Research date:** 2026-03-25
**Valid until:** 2026-04-25 (stable -- no fast-moving dependencies)
