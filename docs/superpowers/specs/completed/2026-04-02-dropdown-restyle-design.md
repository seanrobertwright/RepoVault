# TheGridCN Dropdown Replacement

## Summary

Replace Radix UI DropdownMenu and Select components with TheGridCN-styled alternatives across the app. Two new components: `Dropdown` (action menu) and `DropdownSelect` (controlled form select), both sharing the Tron aesthetic (scanlines, corner brackets, monospace uppercase).

## Components

### `Dropdown` (action menu)
- Direct install of TheGridCN dropdown via shadcn CLI
- Props: `items: DropdownItem[]`, `align`, `children` (trigger), `className`
- Each item: `label`, `icon?`, `shortcut?`, `onSelect?`, `disabled?`, `variant?`, `separator?`
- Replaces Radix `DropdownMenu` in: sidebar, report-detail, sort-dropdown

### `DropdownSelect` (controlled form select)
- New component, same visual style as Dropdown
- Additional props: `value`, `onChange`, `placeholder`, `options: { value, label, icon? }[]`
- Trigger shows current selection with chevron indicator
- Selected item highlighted with `text-primary`
- Replaces Radix `Select` in: report-list (3 filter selects)

## Files changed

| File | Action |
|------|--------|
| `src/components/ui/dropdown.tsx` | New (shadcn install) |
| `src/components/ui/dropdown-select.tsx` | New |
| `src/components/layout/sidebar.tsx` | Edit — replace DropdownMenu |
| `src/components/security/report-detail.tsx` | Edit — replace DropdownMenu |
| `src/components/dashboard/sort-dropdown.tsx` | Edit — replace DropdownMenu |
| `src/components/security/report-list.tsx` | Edit — replace Select with DropdownSelect |

## Theme preservation

All styling uses CSS custom properties (`border-primary/*`, `bg-primary/*`, `text-primary`, `hover:bg-primary/10`). Adapts to active theme automatically.

## Not in scope

- RepoSelector, BranchSelector (searchable — too specialized)
- NotificationDropdown (rich grouped content)
- GlowSelector (button group, not a dropdown)
- Radix UI files stay in codebase (not deleted)
