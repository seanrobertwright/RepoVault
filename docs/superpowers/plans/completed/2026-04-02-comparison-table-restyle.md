# TheGridCN Comparison Table Restyle Implementation Plan

> **For agentic workers:** REQUIRED: Use lril-superpowers:subagent-driven-development (if subagents available) or lril-superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle the comparison table to match TheGridCN's Tron aesthetic while preserving all winner/trophy logic.

**Architecture:** Pure visual restyling of a single component — no new files, no new dependencies, no logic changes.

**Tech Stack:** React, Tailwind CSS

---

## Chunk 1: Comparison Table Restyle

### File Map

| File | Action | Responsibility |
|------|--------|----------------|
| `src/components/compare/comparison-table.tsx` | Edit | Restyle to TheGridCN aesthetic |

---

### Task 1: Restyle the comparison table

**Files:**
- Modify: `src/components/compare/comparison-table.tsx`

- [ ] **Step 1: Add staggered row reveal state**

In `src/components/compare/comparison-table.tsx`, inside the `ComparisonTable` function (after the `metrics` array definition, around line 141), add the staggered reveal state:

After:
```tsx
  function getWinnerIndex(metric: MetricRow): number | null {
```

Before that function, add:
```tsx
  // Staggered row reveal
  const [revealedRow, setRevealedRow] = React.useState(-1);
  React.useEffect(() => {
    let row = 0;
    const interval = setInterval(() => {
      setRevealedRow(row);
      row++;
      if (row >= metrics.length) clearInterval(interval);
    }, 60);
    return () => clearInterval(interval);
  }, [metrics.length]);
```

Also add `React` to the imports. Change line 1's imports — the file uses named imports from "react" currently (none), but we need `React` for `React.useState` and `React.useEffect`. Add at the top of the file after `"use client";`:

```tsx
import * as React from "react";
```

- [ ] **Step 2: Restyle the container wrapper**

Change the outer container (around line 162):

```tsx
    <div className="bg-card border border-destructive/20 rounded-xl overflow-hidden">
```

To:

```tsx
    <div className="relative overflow-hidden rounded border border-primary/30 bg-card/80 backdrop-blur-sm">
```

- [ ] **Step 3: Add scanline overlay and corner decorations**

Right after the opening `<div>` from Step 2, add the scanline overlay:

```tsx
      {/* Scanline overlay */}
      <div className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(0deg,transparent,transparent_2px,rgba(0,0,0,0.03)_2px,rgba(0,0,0,0.03)_4px)]" />
```

And before the closing `</div>` of that same container (at the very end, after the `</table></div>`), add corner decorations:

```tsx
      {/* Corner decorations */}
      <div className="pointer-events-none absolute left-0 top-0 h-3 w-3 border-l-2 border-t-2 border-primary/50" />
      <div className="pointer-events-none absolute right-0 top-0 h-3 w-3 border-r-2 border-t-2 border-primary/50" />
      <div className="pointer-events-none absolute bottom-0 left-0 h-3 w-3 border-b-2 border-l-2 border-primary/50" />
      <div className="pointer-events-none absolute bottom-0 right-0 h-3 w-3 border-b-2 border-r-2 border-primary/50" />
```

- [ ] **Step 4: Restyle the section header**

Change the header bar (around lines 163-170):

```tsx
      <div className="px-5 py-4 border-b border-destructive/20">
        <h2
          className="text-lg font-bold text-foreground flex items-center gap-2"
          style={{ textShadow: "var(--glow-muted)" }}
        >
          Side-by-Side Comparison
        </h2>
      </div>
```

To:

```tsx
      <div className="border-b border-primary/20 px-4 py-2">
        <span className="font-mono text-[10px] uppercase tracking-widest text-foreground/50">
          Side-by-Side Comparison
        </span>
      </div>
```

- [ ] **Step 5: Restyle the table header row**

Change the header row border (around line 176):

```tsx
            <tr className="border-b border-destructive/10">
```

To:

```tsx
            <tr className="border-b border-primary/20">
```

Change the "Metric" header cell (around lines 177-179):

```tsx
              <th className="text-left px-5 py-3 text-sm text-muted-foreground font-medium w-36">
                Metric
              </th>
```

To:

```tsx
              <th className="border-b border-primary/20 px-4 py-3 text-left font-mono text-[10px] uppercase tracking-widest text-foreground/40 w-36">
                Metric
              </th>
```

Change each repo column header cell — update the `<th>` class (around line 181):

```tsx
                <th key={repo.id} className="px-5 py-3 text-left min-w-[150px]">
```

To:

```tsx
                <th key={repo.id} className="border-b border-l border-primary/20 px-4 py-3 text-left min-w-[150px]">
```

- [ ] **Step 6: Restyle the table body rows**

Change each metric row's `<tr>` (around line 215-217):

```tsx
                <tr
                  key={metric.label}
                  className="border-b border-destructive/5 hover:bg-foreground/3 transition-colors"
                >
```

To:

```tsx
                <tr
                  key={metric.label}
                  className={`transition-all duration-300 ${
                    metrics.indexOf(metric) <= revealedRow ? "opacity-100" : "translate-y-1 opacity-0"
                  } ${
                    metrics.indexOf(metric) % 2 === 0 ? "bg-transparent" : "bg-foreground/[0.02]"
                  } border-b border-primary/10 hover:bg-foreground/[0.04]`}
                >
```

Note: Since we're iterating with `.map()` on `metrics`, we need the index. The current code uses `metrics.map((metric) => ...)`. Change it to `metrics.map((metric, ri) => ...)` and use `ri` instead of `metrics.indexOf(metric)`:

```tsx
                <tr
                  key={metric.label}
                  className={`transition-all duration-300 ${
                    ri <= revealedRow ? "opacity-100" : "translate-y-1 opacity-0"
                  } ${
                    ri % 2 === 0 ? "bg-transparent" : "bg-foreground/[0.02]"
                  } border-b border-primary/10 hover:bg-foreground/[0.04]`}
                >
```

So change `{metrics.map((metric) => {` to `{metrics.map((metric, ri) => {`

- [ ] **Step 7: Restyle the metric label cell**

Change the metric label `<td>` padding (around line 218):

```tsx
                  <td className="px-5 py-3">
```

To:

```tsx
                  <td className="border-b border-primary/10 px-4 py-2.5">
```

- [ ] **Step 8: Restyle the value cells**

Change the value `<td>` padding (around line 230):

```tsx
                      <td key={repo.id} className="px-5 py-3">
```

To:

```tsx
                      <td key={repo.id} className="border-b border-l border-primary/10 px-4 py-2.5">
```

- [ ] **Step 9: Verify build succeeds**

Run: `npx next build 2>&1 | tail -10`
Expected: Build completes without errors

- [ ] **Step 10: Commit**

```bash
git add src/components/compare/comparison-table.tsx
git commit -m "feat: restyle comparison table with TheGridCN aesthetic"
```
