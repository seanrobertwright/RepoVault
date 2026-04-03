# Grid Scan Hero Panel Background

## Summary

Replace the existing hero panel background effects (GridOverlay, GlowOrbs, ParticleField) with the ReactBits Grid Scan component — a WebGL shader-based grid with an animated scan beam, bloom, and chromatic aberration post-processing. Color dynamically matches the active theme via `--glow-color`.

## Decisions

- **Approach:** Full Three.js port of ReactBits GridScan
- **Placement:** Hero panel (left side of login page), replacing existing atmospheric effects
- **Color source:** `--glow-color` CSS variable, resolved to hex via existing `useResolvedHex` hook
- **Webcam/face tracking:** Disabled (not needed for background effect)
- **Post-processing:** Enabled (bloom + chromatic aberration)
- **Scan style:** `pingpong` direction, 3s duration, 2s delay between sweeps

## Accessibility & Fallback

- **Reduced motion:** The GridScan always renders (user explicitly wants animations on this page). No reduced-motion gating.
- **WebGL fallback:** If `canvas.getContext('webgl')` fails, the component renders nothing (transparent div). The hero panel content (logo, text) is layered above and remains fully usable.
- **"use client"** directive required on `grid-scan.tsx` (Three.js is browser-only).

## Component: `grid-scan.tsx`

Port of the ReactBits GridScan (TypeScript + Tailwind version), minus the `face-api.js` dependency. Uses Three.js for WebGL rendering and `postprocessing` for bloom/chromatic aberration.

**Props used in integration:**
- `linesColor` — hex color for grid lines (from `--glow-color`)
- `scanColor` — hex color for scan beam (from `--glow-color`)
- `gridScale` — `1` (default)
- `scanDuration` — `3` (seconds per sweep)
- `scanDelay` — `2` (seconds between sweeps)
- `scanDirection` — `"pingpong"`
- `scanOpacity` — `0.5`
- `scanGlow` — `1.5`
- `bloomIntensity` — `1.0`
- `enableWebcam` — `false`
- `enablePost` — `true`
- `className` / `style` — passthrough

**Location:** `src/components/ui/grid-scan.tsx`

## Integration: `hero-panel.tsx`

Replace the three existing atmospheric effect components with a single GridScan:

**Removed from hero-panel.tsx imports:**
- `GridOverlay` from `@/components/login/grid-overlay`
- `GlowOrbs` from `@/components/login/glow-orbs`
- `ParticleField` from `@/components/login/particle-field`

**Added:**
- `GridScan` from `@/components/ui/grid-scan`
- `useResolvedHex` from `@/hooks/use-resolved-hex`

The hero panel becomes:
```tsx
const glowHex = useResolvedHex("--glow-color");

// In JSX — atmospheric effects layer:
<div className="absolute inset-0" style={effectsStyle}>
  <GridScan
    linesColor={glowHex}
    scanColor={glowHex}
    scanDirection="pingpong"
    scanDuration={3}
    scanDelay={2}
    enableWebcam={false}
    enablePost={true}
  />
</div>
```

The GridScan canvas fills its container via `width: 100%; height: 100%` and handles resize via a ResizeObserver (already part of the ReactBits source).

## Dependencies

New npm packages:
- `three` — WebGL rendering
- `postprocessing` — bloom, chromatic aberration effects

Not needed (excluded from port):
- `face-api.js` — webcam face tracking (stripped from component)

## Files

| File | Action |
|------|--------|
| `src/components/ui/grid-scan.tsx` | New — GridScan component port |
| `src/components/login/hero-panel.tsx` | Edit — replace effects with GridScan |
| `package.json` | Edit — add three, postprocessing |
