# TheGridCN Sidebar Restyle

## Summary

Apply TheGridCN's Tron aesthetic to the existing sidebar: scanline overlay, corner brackets on header, monospace uppercase group labels, and `border-primary`-tinted sidebar variables. No structural or logic changes.

## Changes

### globals.css — Sidebar CSS variables
Update `--sidebar-accent` and `--sidebar-border` across all 6 themes to use primary-tinted values:
- `--sidebar-border`: shift to use each theme's primary hue at ~0.08 chroma (more visible, primary-tinted)
- `--sidebar-accent`: shift to use each theme's primary hue at ~0.06 chroma (subtle primary tint on hover)

### sidebar.tsx (UI primitive) — Scanline overlay
Add scanline overlay div inside the inner sidebar wrapper (`data-slot="sidebar-inner"`) alongside children. Also add `relative overflow-hidden` to the inner wrapper for positioning context.

### sidebar.tsx (UI primitive) — Group label monospace styling
Update `SidebarGroupLabel` default classes to: `font-mono text-[10px] uppercase tracking-widest text-sidebar-foreground/50`

### sidebar.tsx (layout) — Corner brackets and header border
Add corner bracket decorations to the sidebar header area. Add a `border-b border-sidebar-border` separator below the header.

## Theme preservation
All changes use sidebar CSS variables that are defined per-theme in globals.css.

## Files

| File | Action |
|------|--------|
| `src/app/globals.css` | Edit — update sidebar-border and sidebar-accent variables |
| `src/components/ui/sidebar.tsx` | Edit — add scanline, update group label classes |
| `src/components/layout/sidebar.tsx` | Edit — add corner brackets to header |
