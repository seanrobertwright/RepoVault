# TheGridCN Comparison Table Restyle

## Summary

Restyle the existing comparison table component (`src/components/compare/comparison-table.tsx`) to match TheGridCN's Tron-inspired aesthetic while preserving all existing repo comparison logic — winner detection, trophy highlighting, per-repo color coding, and metric formatting.

## Approach

Adapt the visual styling only. The TheGridCN ComparisonTable is a generic `features/columns` component; our table has rich repo-specific logic that doesn't fit that model. We adopt TheGridCN's visual elements into our existing component structure.

## What stays (existing logic preserved)

- Winner detection (`getWinnerIndex`) + trophy icons with per-repo color glow
- Per-repo colored column headers with dot indicators and external links
- All 8 metric rows (Stars, Forks, Open Issues, Language, Last Activity, Age, Latest Release, Archived)
- `ComparisonTableProps` interface (`repos`, `repoColors`, `dataAsOf`)
- Data freshness timestamp
- Helper functions (`formatDate`, `formatFreshness`, `repoAge`, `formatCount`)

## Visual changes (TheGridCN style adoption)

| Element | Current | TheGridCN Style |
|---------|---------|-----------------|
| Container | `bg-card border border-destructive/20 rounded-xl` | `bg-card/80 backdrop-blur-sm border border-primary/30 rounded` |
| Section label | `text-lg font-bold` with `textShadow: glow-muted` | `text-[10px] uppercase tracking-widest text-foreground/50 font-mono` |
| Header "Metric" cell | `text-sm text-muted-foreground` | `font-mono text-[10px] uppercase tracking-widest text-foreground/40` |
| Table borders | `border-destructive/20`, `border-destructive/10`, `border-destructive/5` | `border-primary/20`, `border-primary/10` |
| Row hover | `hover:bg-foreground/3` | Alternating `bg-foreground/[0.02]` on even rows + hover |
| Animation | None | Staggered row reveal (60ms per row) |
| Decoration: scanline | None | `bg-[repeating-linear-gradient(...)]` overlay |
| Decoration: corners | None | 4 corner bracket divs (`border-primary/50`) |

## Theme preservation

All visual changes use CSS custom properties that adapt to the active theme:
- `border-primary/*` — follows `--primary` per theme
- `bg-primary/*` — follows `--primary` per theme
- `text-primary` — follows `--primary` per theme
- Corner brackets use `border-primary/50` — adapts per theme
- Winner glow uses per-repo `repoColors` — theme-independent, unchanged

## Files

| File | Action |
|------|--------|
| `src/components/compare/comparison-table.tsx` | Edit — restyle only |
