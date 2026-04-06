# TheGridCN Dropdown Replacement Implementation Plan

> **For agentic workers:** REQUIRED: Use lril-superpowers:subagent-driven-development (if subagents available) or lril-superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace Radix UI DropdownMenu and Select with TheGridCN-styled `Dropdown` (action menu) and `DropdownSelect` (controlled form select).

**Architecture:** Install TheGridCN's Dropdown via shadcn CLI, create a `DropdownSelect` variant with value/onChange state, then migrate 4 consumer files from Radix to the new components.

**Tech Stack:** React, Tailwind CSS, shadcn registry

---

## Chunk 1: New Components + Migrations

### File Map

| File | Action | Responsibility |
|------|--------|----------------|
| `src/components/ui/dropdown.tsx` | Create (shadcn install) | TheGridCN action menu |
| `src/components/ui/dropdown-select.tsx` | Create | Controlled form select with TheGridCN style |
| `src/components/security/report-detail.tsx` | Modify | Replace DropdownMenu with Dropdown |
| `src/components/layout/sidebar.tsx` | Modify | Replace DropdownMenu with Dropdown |
| `src/components/dashboard/sort-dropdown.tsx` | Modify | Replace DropdownMenu with DropdownSelect |
| `src/components/security/report-list.tsx` | Modify | Replace Select with DropdownSelect |

---

### Task 1: Install TheGridCN Dropdown

**Files:**
- Create: `src/components/ui/dropdown.tsx`

- [ ] **Step 1: Install via shadcn CLI**

Run:
```bash
npx shadcn@latest add @thegridcn/dropdown
```

This creates `src/components/dropdown.tsx`. Move it to the ui directory:
```bash
mv src/components/dropdown.tsx src/components/ui/dropdown.tsx
```

- [ ] **Step 2: Verify the file exists and compiles**

Run: `npx tsc --noEmit --pretty 2>&1 | grep -i "dropdown\|error" | head -10`
Expected: no errors

- [ ] **Step 3: Commit**

```bash
git add src/components/ui/dropdown.tsx
git commit -m "feat: add TheGridCN Dropdown component"
```

---

### Task 2: Create DropdownSelect component

**Files:**
- Create: `src/components/ui/dropdown-select.tsx`

- [ ] **Step 1: Create the component**

Write this to `src/components/ui/dropdown-select.tsx`:

```tsx
"use client"

import * as React from "react"
import { ChevronDown } from "lucide-react"
import { cn } from "@/lib/utils"

interface DropdownSelectOption {
  value: string
  label: string
  icon?: React.ReactNode
}

interface DropdownSelectProps {
  options: DropdownSelectOption[]
  value: string
  onChange: (value: string) => void
  placeholder?: string
  align?: "left" | "right"
  triggerClassName?: string
  className?: string
}

export function DropdownSelect({
  options,
  value,
  onChange,
  placeholder = "Select...",
  align = "left",
  triggerClassName,
  className,
}: DropdownSelectProps) {
  const [open, setOpen] = React.useState(false)
  const ref = React.useRef<HTMLDivElement>(null)

  const selected = options.find((o) => o.value === value)

  // Close on outside click
  React.useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [open])

  // Close on Escape
  React.useEffect(() => {
    if (!open) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    window.addEventListener("keydown", handler)
    return () => window.removeEventListener("keydown", handler)
  }, [open])

  return (
    <div ref={ref} className={cn("relative inline-block", className)}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className={cn(
          "flex items-center gap-2 rounded border border-primary/30 bg-card/80 px-3 py-1.5 font-mono text-[10px] uppercase tracking-widest text-foreground/60 backdrop-blur-sm transition-colors hover:border-primary/50 hover:text-primary",
          triggerClassName
        )}
      >
        {selected?.icon && (
          <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center text-foreground/30">
            {selected.icon}
          </span>
        )}
        <span className="flex-1 text-left">{selected?.label || placeholder}</span>
        <ChevronDown className={cn("h-3 w-3 shrink-0 transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div
          data-slot="tron-dropdown-select"
          className={cn(
            "absolute z-50 mt-1 min-w-[180px] overflow-hidden rounded border border-primary/30 bg-card/95 py-1 shadow-[0_0_20px_rgba(var(--primary-rgb,0,180,255),0.08)] backdrop-blur-md",
            align === "left" ? "left-0" : "right-0"
          )}
        >
          {/* Scanline */}
          <div className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(0deg,transparent,transparent_2px,rgba(0,0,0,0.03)_2px,rgba(0,0,0,0.03)_4px)]" />

          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => {
                onChange(option.value)
                setOpen(false)
              }}
              className={cn(
                "relative flex w-full items-center gap-2.5 px-3 py-1.5 text-left font-mono text-[10px] uppercase tracking-widest transition-colors",
                option.value === value
                  ? "text-primary bg-primary/10"
                  : "text-foreground/60 hover:bg-primary/10 hover:text-primary"
              )}
            >
              {option.icon && (
                <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center text-foreground/30">
                  {option.icon}
                </span>
              )}
              <span className="flex-1">{option.label}</span>
              {option.value === value && (
                <span className="text-primary">
                  <svg width="10" height="10" viewBox="0 0 14 14" fill="none" className="inline">
                    <path d="M3 7l3 3 5-6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </span>
              )}
            </button>
          ))}

          {/* Corner decorations */}
          <div className="pointer-events-none absolute left-0 top-0 h-2 w-2 border-l border-t border-primary/40" />
          <div className="pointer-events-none absolute right-0 top-0 h-2 w-2 border-r border-t border-primary/40" />
          <div className="pointer-events-none absolute bottom-0 left-0 h-2 w-2 border-b border-l border-primary/40" />
          <div className="pointer-events-none absolute bottom-0 right-0 h-2 w-2 border-b border-r border-primary/40" />
        </div>
      )}
    </div>
  )
}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit --pretty 2>&1 | grep -i "dropdown-select\|error" | head -10`
Expected: no errors

- [ ] **Step 3: Commit**

```bash
git add src/components/ui/dropdown-select.tsx
git commit -m "feat: add DropdownSelect component with TheGridCN styling"
```

---

### Task 3: Migrate report-detail.tsx (export menu)

**Files:**
- Modify: `src/components/security/report-detail.tsx`

- [ ] **Step 1: Replace DropdownMenu import**

In `src/components/security/report-detail.tsx`, replace the import (lines 18-23):

```tsx
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
```

With:

```tsx
import { Dropdown } from "@/components/ui/dropdown";
```

- [ ] **Step 2: Replace the export dropdown JSX**

Replace the DropdownMenu block (lines 208-226):

```tsx
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm">
                  <Download className="h-4 w-4 mr-1.5" />
                  Export
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => downloadExport(report.id, "pdf", report.repoName)}>
                  PDF
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => downloadExport(report.id, "docx", report.repoName)}>
                  DOCX
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => downloadExport(report.id, "md", report.repoName)}>
                  Markdown
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
```

With:

```tsx
            <Dropdown
              align="right"
              items={[
                { label: "PDF", onSelect: () => downloadExport(report.id, "pdf", report.repoName) },
                { label: "DOCX", onSelect: () => downloadExport(report.id, "docx", report.repoName) },
                { label: "Markdown", onSelect: () => downloadExport(report.id, "md", report.repoName) },
              ]}
            >
              <Button variant="outline" size="sm">
                <Download className="h-4 w-4 mr-1.5" />
                Export
              </Button>
            </Dropdown>
```

- [ ] **Step 3: Verify build**

Run: `npx next build 2>&1 | tail -5`

- [ ] **Step 4: Commit**

```bash
git add src/components/security/report-detail.tsx
git commit -m "refactor: migrate report export dropdown to TheGridCN Dropdown"
```

---

### Task 4: Migrate sidebar.tsx (user menu)

**Files:**
- Modify: `src/components/layout/sidebar.tsx`

- [ ] **Step 1: Replace DropdownMenu import**

In `src/components/layout/sidebar.tsx`, replace the import (lines 60-64):

```tsx
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
```

With:

```tsx
import { Dropdown } from "@/components/ui/dropdown";
```

- [ ] **Step 2: Replace the user session dropdown JSX**

Replace the DropdownMenu block (lines 400-438):

```tsx
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <SidebarMenuButton
                    size="lg"
                  >
                    {session.user.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={session.user.image}
                        alt={session.user.name || "User"}
                        className="size-8 rounded-full border border-primary/30 shrink-0"
                      />
                    ) : (
                      <div className="size-8 rounded-full bg-primary/20 border border-primary/30 shrink-0 flex items-center justify-center text-primary font-bold text-xs">
                        {session.user.name?.charAt(0) || "U"}
                      </div>
                    )}
                    <div className="flex flex-col truncate text-left">
                      <span className="text-sm font-medium text-foreground truncate">
                        {session.user.name}
                      </span>
                      <span className="text-xs text-muted-foreground truncate">
                        GitHub
                      </span>
                    </div>
                    <ChevronsUpDown className="ml-auto size-4 text-muted-foreground" />
                  </SidebarMenuButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  side="top"
                  align="start"
                  className="w-[--radix-dropdown-menu-trigger-width] min-w-48"
                >
                  <DropdownMenuItem onClick={() => signOut()}>
                    <LogOut className="mr-2 size-4" />
                    Sign out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
```

With:

```tsx
              <Dropdown
                align="left"
                items={[
                  {
                    label: "Sign out",
                    icon: <LogOut className="size-3.5" />,
                    onSelect: () => signOut(),
                  },
                ]}
              >
                <SidebarMenuButton
                  size="lg"
                >
                  {session.user.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={session.user.image}
                      alt={session.user.name || "User"}
                      className="size-8 rounded-full border border-primary/30 shrink-0"
                    />
                  ) : (
                    <div className="size-8 rounded-full bg-primary/20 border border-primary/30 shrink-0 flex items-center justify-center text-primary font-bold text-xs">
                      {session.user.name?.charAt(0) || "U"}
                    </div>
                  )}
                  <div className="flex flex-col truncate text-left">
                    <span className="text-sm font-medium text-foreground truncate">
                      {session.user.name}
                    </span>
                    <span className="text-xs text-muted-foreground truncate">
                      GitHub
                    </span>
                  </div>
                  <ChevronsUpDown className="ml-auto size-4 text-muted-foreground" />
                </SidebarMenuButton>
              </Dropdown>
```

Also remove the now-unused imports from the lucide import block if `ChevronsUpDown` is no longer needed elsewhere. Check first — it's likely only used in this dropdown trigger, so it stays since we're still using it in the trigger content.

- [ ] **Step 3: Verify build**

Run: `npx next build 2>&1 | tail -5`

- [ ] **Step 4: Commit**

```bash
git add src/components/layout/sidebar.tsx
git commit -m "refactor: migrate sidebar user menu to TheGridCN Dropdown"
```

---

### Task 5: Migrate sort-dropdown.tsx

**Files:**
- Modify: `src/components/dashboard/sort-dropdown.tsx`

This component uses `DropdownMenuRadioGroup` with `value`/`onValueChange` — it's a controlled select. Replace with `DropdownSelect`.

- [ ] **Step 1: Rewrite sort-dropdown.tsx**

Replace the entire file content with:

```tsx
"use client";

import { useState, useEffect } from "react";
import { DropdownSelect } from "@/components/ui/dropdown-select";
import { type SortOption, SORT_LABELS } from "@/lib/sort-repos";

export { type SortOption, SORT_LABELS };

interface SortDropdownProps {
  value: SortOption;
  onChange: (value: SortOption) => void;
}

export function SortDropdown({ value, onChange }: SortDropdownProps) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const options = (Object.keys(SORT_LABELS) as SortOption[]).map((key) => ({
    value: key,
    label: SORT_LABELS[key],
  }));

  if (!mounted) {
    return (
      <button className="flex items-center gap-2 rounded border border-primary/30 bg-card/80 px-3 py-1.5 font-mono text-[10px] uppercase tracking-widest text-foreground/60">
        Sort: {SORT_LABELS[value]}
      </button>
    );
  }

  return (
    <DropdownSelect
      options={options}
      value={value}
      onChange={(v) => onChange(v as SortOption)}
      align="right"
    />
  );
}
```

- [ ] **Step 2: Verify build**

Run: `npx next build 2>&1 | tail -5`

- [ ] **Step 3: Commit**

```bash
git add src/components/dashboard/sort-dropdown.tsx
git commit -m "refactor: migrate SortDropdown to TheGridCN DropdownSelect"
```

---

### Task 6: Migrate report-list.tsx (filter selects)

**Files:**
- Modify: `src/components/security/report-list.tsx`

Replace 3 Radix `Select` components with `DropdownSelect`.

- [ ] **Step 1: Replace Select import**

In `src/components/security/report-list.tsx`, replace the import (lines 6-12):

```tsx
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
```

With:

```tsx
import { DropdownSelect } from "@/components/ui/dropdown-select";
```

- [ ] **Step 2: Replace the 3 Select components**

Replace the Status select (lines 80-94):

```tsx
        <Select
          value={filters.status || "all"}
          onValueChange={(v) => updateFilter("status", v === "all" ? "" : v)}
        >
          <SelectTrigger className="w-[140px]">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="completed">Completed</SelectItem>
            <SelectItem value="running">Running</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
            <SelectItem value="failed">Failed</SelectItem>
          </SelectContent>
        </Select>
```

With:

```tsx
        <DropdownSelect
          value={filters.status || "all"}
          onChange={(v) => updateFilter("status", v === "all" ? "" : v)}
          placeholder="Status"
          options={[
            { value: "all", label: "All statuses" },
            { value: "completed", label: "Completed" },
            { value: "running", label: "Running" },
            { value: "pending", label: "Pending" },
            { value: "failed", label: "Failed" },
          ]}
        />
```

Replace the Age select (lines 96-109):

```tsx
        <Select
          value={filters.age || "all"}
          onValueChange={(v) => updateFilter("age", v === "all" ? "" : v)}
        >
          <SelectTrigger className="w-[140px]">
            <SelectValue placeholder="Age" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Any age</SelectItem>
            <SelectItem value="7d">Last 7 days</SelectItem>
            <SelectItem value="30d">Last 30 days</SelectItem>
            <SelectItem value="90d">Last 90 days</SelectItem>
          </SelectContent>
        </Select>
```

With:

```tsx
        <DropdownSelect
          value={filters.age || "all"}
          onChange={(v) => updateFilter("age", v === "all" ? "" : v)}
          placeholder="Age"
          options={[
            { value: "all", label: "Any age" },
            { value: "7d", label: "Last 7 days" },
            { value: "30d", label: "Last 30 days" },
            { value: "90d", label: "Last 90 days" },
          ]}
        />
```

Replace the Sort select (lines 111-125):

```tsx
        <Select
          value={filters.sort || "worst"}
          onValueChange={(v) => updateFilter("sort", v)}
        >
          <SelectTrigger className="w-[150px]">
            <SelectValue placeholder="Sort" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="worst">Worst first</SelectItem>
            <SelectItem value="best">Best first</SelectItem>
            <SelectItem value="newest">Newest first</SelectItem>
            <SelectItem value="oldest">Oldest first</SelectItem>
            <SelectItem value="name">Name A-Z</SelectItem>
          </SelectContent>
        </Select>
```

With:

```tsx
        <DropdownSelect
          value={filters.sort || "worst"}
          onChange={(v) => updateFilter("sort", v)}
          placeholder="Sort"
          options={[
            { value: "worst", label: "Worst first" },
            { value: "best", label: "Best first" },
            { value: "newest", label: "Newest first" },
            { value: "oldest", label: "Oldest first" },
            { value: "name", label: "Name A-Z" },
          ]}
        />
```

- [ ] **Step 3: Verify build**

Run: `npx next build 2>&1 | tail -5`

- [ ] **Step 4: Commit**

```bash
git add src/components/security/report-list.tsx
git commit -m "refactor: migrate security report filters to TheGridCN DropdownSelect"
```
