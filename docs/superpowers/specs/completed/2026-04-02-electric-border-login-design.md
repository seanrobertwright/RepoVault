# Electric Border on Login Card

## Summary

Wrap the login card ("Access the Vault") with the ReactBits Electric Border component — a canvas-based animated border effect that uses Perlin-like noise to create a crackling, electric perimeter. The border color dynamically matches the active theme via `--glow-color`.

## Decisions

- **Placement:** Login card only (not logo, not panel divider)
- **Color source:** `--glow-color` CSS variable, resolved to hex at runtime
- **Intensity:** `chaos: 0.10`, `speed: 1.0` (balanced preset)
- **Border radius:** `12` (matches card's `rounded-xl`)
- **Reduced motion:** ElectricBorder is omitted entirely when `prefers-reduced-motion: reduce` is active

## Component: `electric-border.tsx`

Copy of the ReactBits ElectricBorder (TypeScript + Tailwind version). Standalone canvas-based animation with no external dependencies.

**Props:**
- `children` — content to wrap
- `color` — hex color string for the border
- `speed` — animation speed multiplier (default 1)
- `chaos` — noise amplitude (default 0.12)
- `borderRadius` — corner rounding (default 24)
- `className` / `style` — passthrough styling

**Location:** `src/components/ui/electric-border.tsx`

## Hook: `useResolvedHex`

Resolves a CSS custom property (oklch or any format) to a hex string using the browser's canvas color parsing.

**Approach:**
1. Read `getComputedStyle(el).getPropertyValue('--glow-color')`
2. Assign to a temporary 2D canvas context's `fillStyle` — browser normalizes to rgb
3. Convert rgb to hex
4. Re-resolve on theme changes via MutationObserver on `data-theme` attribute

**Location:** `src/hooks/use-resolved-hex.ts`

## Integration: `login-panel.tsx`

Wrap `<LoginCard />` with `<ElectricBorder>`:

```tsx
<ElectricBorder color={glowHex} chaos={0.10} speed={1.0} borderRadius={12}>
  <LoginCard />
</ElectricBorder>
```

The `reducedMotion` prop is passed down from `login-page.tsx`. When true, render `<LoginCard />` without the wrapper.

## Files

| File | Action |
|------|--------|
| `src/components/ui/electric-border.tsx` | New |
| `src/hooks/use-resolved-hex.ts` | New |
| `src/components/login/login-panel.tsx` | Edit — wrap LoginCard |
| `src/components/login/login-page.tsx` | Edit — pass reducedMotion to LoginPanel |
