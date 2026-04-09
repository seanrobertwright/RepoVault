# Drag and Drop Implementation Plan

> **For agentic workers:** REQUIRED: Use lril-superpowers:subagent-driven-development (if subagents available) or lril-superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let users drag repo cards from any page onto sidebar targets (Collections, Projects, Security) to add repos without navigating away.

**Architecture:** Single `DragDropProvider` at layout level using @dnd-kit, wrapping both sidebar and page content inside the existing `SidebarProvider`. Nested DnD contexts for sidebar reorder remain untouched. Drop handling uses `data.type` discriminator to route events to the correct handler.

**Tech Stack:** @dnd-kit/core (already installed), React context, Next.js App Router, Prisma, existing toast system.

**Spec:** `docs/superpowers/specs/2026-04-09-drag-and-drop-design.md`

---

## File Structure

### New Files

| File | Responsibility |
|------|---------------|
| `src/components/dnd/types.ts` | Shared types: `RepoDragData`, droppable ID constants, context type |
| `src/components/dnd/drag-drop-provider.tsx` | Top-level DndContext, DragOverlay, drop handler orchestration, context for `isDraggingRepo` and pending drop state |
| `src/components/dnd/draggable-repo-card.tsx` | Wraps `RepoCard` with `useDraggable`, hover hints, click suppression |
| `src/components/dnd/droppable-sidebar-item.tsx` | Wraps sidebar items with `useDroppable`, highlight styles |
| `src/components/dnd/repo-card-drag-overlay.tsx` | Mini card overlay (~60% size) that follows cursor |
| `src/components/dnd/drop-picker-dialog.tsx` | Modal for parent-label drops: full list + search + create new |
| `src/components/dnd/use-auto-expand.ts` | Hook for sidebar auto-expand on drag hover (500ms timer) |
| `src/app/api/repos/import-single/route.ts` | New API: star + import external repo, return DB record |

### Modified Files

| File | Change |
|------|--------|
| `src/components/layout/app-shell.tsx` | Wrap content with `DragDropProvider` inside `SidebarProvider` |
| `src/components/layout/sidebar.tsx` | Wrap Collections/Projects/Security with `DroppableSidebarItem`, add auto-expand logic |
| `src/app/(dashboard)/dashboard-client.tsx` | Replace `RepoCard` with `DraggableRepoCard` |
| `src/app/(dashboard)/repos/all-repos-client.tsx` | Replace `RepoCard` with `DraggableRepoCard` (via RepoGrid) |
| `src/app/(dashboard)/trending/trending-client.tsx` | Replace `RepoCard` with `DraggableRepoCard` |
| `src/components/scout/scout-chat.tsx` | Wrap Scout repo cards with `DraggableRepoCard` |
| `src/app/(dashboard)/security/security-reports-client.tsx` | Read `newReport` query param, auto-open dialog |
| `src/components/security/new-report-dialog.tsx` | Accept optional `defaultRepoName` prop to pre-fill |

---

## Chunk 1: Foundation (Types, Provider, Overlay)

### Task 1: Shared Types

**Files:**
- Create: `src/components/dnd/types.ts`

- [ ] **Step 1: Create the types file**

```typescript
// src/components/dnd/types.ts
import type { RepoCardData } from "@/components/dashboard/repo-card";

export interface RepoDragData {
  type: "repo-card";
  repoId: string;
  fullName: string;
  name: string;
  owner: string;
  stargazersCount: number;
  source: "dashboard" | "repos" | "trending" | "scout";
  isExternal: boolean;
}

export interface DropTarget {
  type: "collection" | "project" | "security";
  id?: string;    // undefined for parent labels and security
  name?: string;
}

// Droppable ID helpers
export const DROPPABLE_IDS = {
  collectionParent: "drop-collection-parent",
  projectParent: "drop-project-parent",
  security: "drop-security",
  collection: (id: string) => `drop-collection-${id}`,
  project: (id: string) => `drop-project-${id}`,
} as const;

export function parseDroppableId(id: string): DropTarget | null {
  if (id === DROPPABLE_IDS.collectionParent) return { type: "collection" };
  if (id === DROPPABLE_IDS.projectParent) return { type: "project" };
  if (id === DROPPABLE_IDS.security) return { type: "security" };
  if (id.startsWith("drop-collection-")) return { type: "collection", id: id.replace("drop-collection-", "") };
  if (id.startsWith("drop-project-")) return { type: "project", id: id.replace("drop-project-", "") };
  return null;
}

export function buildRepoDragData(repo: RepoCardData, source: RepoDragData["source"]): RepoDragData {
  return {
    type: "repo-card",
    repoId: repo.id,
    fullName: repo.fullName,
    name: repo.name,
    owner: repo.owner,
    stargazersCount: repo.stargazersCount,
    source,
    // Trending/Scout pages use "github:{fullName}" as synthetic IDs for non-DB repos
    // (see trending-client.tsx line 74: id: `github:${repo.fullName}`)
    isExternal: repo.id.startsWith("github:"),
  };
}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | head -20`
Expected: No errors related to the new file

- [ ] **Step 3: Commit**

```bash
git add src/components/dnd/types.ts
git commit -m "feat(dnd): add shared types and droppable ID helpers"
```

---

### Task 2: Drag Overlay Component

**Files:**
- Create: `src/components/dnd/repo-card-drag-overlay.tsx`

- [ ] **Step 1: Create the mini card overlay**

```tsx
// src/components/dnd/repo-card-drag-overlay.tsx
"use client";

import type { RepoDragData } from "./types";

export function RepoCardDragOverlay({ data }: { data: RepoDragData }) {
  return (
    <div
      className="pointer-events-none w-[220px] rounded-lg border border-primary/30 bg-card/95 p-3 shadow-lg shadow-primary/10 backdrop-blur-sm"
      style={{ transform: "rotate(2deg)" }}
    >
      <div className="text-sm font-semibold text-foreground truncate">
        {data.name}
      </div>
      <div className="text-xs text-muted-foreground truncate">{data.owner}</div>
      <div className="mt-1.5 flex items-center gap-2 text-xs text-muted-foreground">
        <span className="text-yellow-400">&#9733; {data.stargazersCount.toLocaleString()}</span>
        {data.isExternal && (
          <span className="rounded bg-primary/10 px-1.5 py-0.5 text-primary text-[10px]">
            external
          </span>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | head -20`
Expected: Clean

- [ ] **Step 3: Commit**

```bash
git add src/components/dnd/repo-card-drag-overlay.tsx
git commit -m "feat(dnd): add mini card drag overlay component"
```

---

### Task 3: DragDropProvider

**Files:**
- Create: `src/components/dnd/drag-drop-provider.tsx`
- Modify: `src/components/layout/app-shell.tsx`

- [ ] **Step 1: Create the provider**

```tsx
// src/components/dnd/drag-drop-provider.tsx
"use client";

import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  pointerWithin,
  type DragStartEvent,
  type DragEndEvent,
} from "@dnd-kit/core";
import { RepoCardDragOverlay } from "./repo-card-drag-overlay";
import { parseDroppableId, type RepoDragData, type DropTarget } from "./types";

interface PendingDrop {
  repo: RepoDragData;
  target: DropTarget;
}

interface DragDropContextValue {
  isDraggingRepo: boolean;
  pendingDrop: PendingDrop | null;
  clearPendingDrop: () => void;
}

const DragDropContext = createContext<DragDropContextValue>({
  isDraggingRepo: false,
  pendingDrop: null,
  clearPendingDrop: () => {},
});

export function useDragDropContext() {
  return useContext(DragDropContext);
}

export function DragDropProvider({ children }: { children: ReactNode }) {
  const [activeData, setActiveData] = useState<RepoDragData | null>(null);
  const [pendingDrop, setPendingDrop] = useState<PendingDrop | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  );

  const handleDragStart = useCallback((event: DragStartEvent) => {
    const data = event.active.data.current as RepoDragData | undefined;
    if (data?.type === "repo-card") {
      setActiveData(data);
    }
  }, []);

  const handleDragEnd = useCallback((event: DragEndEvent) => {
    const data = event.active.data.current as RepoDragData | undefined;
    setActiveData(null);

    // Only handle repo-card drops (not sidebar reorder)
    if (data?.type !== "repo-card" || !event.over) return;

    const target = parseDroppableId(event.over.id as string);
    if (!target) return;

    // If dropping on a specific sub-item, we have the target ID -- handle immediately
    // If dropping on parent label or security, set as pending for the picker or navigation
    setPendingDrop({ repo: data, target });
  }, []);

  const clearPendingDrop = useCallback(() => {
    setPendingDrop(null);
  }, []);

  return (
    <DragDropContext.Provider
      value={{
        isDraggingRepo: activeData !== null,
        pendingDrop,
        clearPendingDrop,
      }}
    >
      <DndContext
        sensors={sensors}
        collisionDetection={pointerWithin}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        {children}
        <DragOverlay dropAnimation={null}>
          {activeData && <RepoCardDragOverlay data={activeData} />}
        </DragOverlay>
      </DndContext>
    </DragDropContext.Provider>
  );
}
```

- [ ] **Step 2: Wire into app-shell.tsx**

In `src/components/layout/app-shell.tsx`, two changes:

1. **Hoist `ToastProvider` above `SidebarProvider`** so that `DragDropProvider` (and the sidebar) can use `useToast()`. Move `<ToastProvider>` from wrapping only `{children}` to wrapping the entire `SidebarProvider` block. Remove the inner `<ToastProvider>` wrapper around `{children}`.

2. **Add `DragDropProvider`** inside `ToastProvider` and `SidebarProvider`.

Add imports:
```tsx
import { DragDropProvider } from "@/components/dnd/drag-drop-provider";
```

The resulting JSX structure:
```tsx
<ToastProvider>
  <SidebarProvider>
    <DragDropProvider>
      <Sidebar />
      <SidebarInset>
        {/* Top bar */}
        <div className="sticky top-0 z-30 ...">...</div>
        <div className="p-6 lg:p-8">{children}</div>
        <HelpModal ... />
      </SidebarInset>
    </DragDropProvider>
  </SidebarProvider>
</ToastProvider>
```

Note: `ToastProvider` was previously only around `{children}`. Moving it up ensures `DragDropProvider`, `DropPickerDialog`, and sidebar components can all call `useToast()`.

- [ ] **Step 3: Verify TypeScript compiles and app loads**

Run: `npx tsc --noEmit 2>&1 | head -20`
Expected: Clean

- [ ] **Step 4: Commit**

```bash
git add src/components/dnd/drag-drop-provider.tsx src/components/layout/app-shell.tsx
git commit -m "feat(dnd): add DragDropProvider and wire into app shell"
```

---

## Chunk 2: Draggable Cards

### Task 4: DraggableRepoCard Component

**Files:**
- Create: `src/components/dnd/draggable-repo-card.tsx`

- [ ] **Step 1: Create the draggable wrapper**

```tsx
// src/components/dnd/draggable-repo-card.tsx
"use client";

import { useRef } from "react";
import { useDraggable } from "@dnd-kit/core";
import { RepoCard, type RepoCardData } from "@/components/dashboard/repo-card";
import { buildRepoDragData, type RepoDragData } from "./types";

interface DraggableRepoCardProps {
  repo: RepoCardData;
  source: RepoDragData["source"];
  onViewerOpen: (repo: RepoCardData) => void;
  className?: string;
}

export function DraggableRepoCard({
  repo,
  source,
  onViewerOpen,
  className,
}: DraggableRepoCardProps) {
  const dragData = buildRepoDragData(repo, source);
  const didDragRef = useRef(false);

  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `draggable-${repo.id}`,
    data: dragData,
  });

  // Track drag start to suppress click after drag
  const handlePointerDown = (e: React.PointerEvent) => {
    didDragRef.current = false;
    listeners?.onPointerDown?.(e as any);
  };

  // If a drag happened, suppress the next click
  const handleViewerOpen = (r: RepoCardData) => {
    if (didDragRef.current) {
      didDragRef.current = false;
      return;
    }
    onViewerOpen(r);
  };

  // Detect when drag actually started (isDragging flips)
  if (isDragging) {
    didDragRef.current = true;
  }

  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      onPointerDown={handlePointerDown}
      className={`${isDragging ? "opacity-40" : "cursor-grab hover:shadow-[0_0_12px_var(--primary-glow,rgba(0,240,255,0.15))] transition-shadow"} ${className ?? ""}`}
      style={{ touchAction: "none" }}
    >
      <RepoCard
        repo={repo}
        onViewerOpen={handleViewerOpen}
        className={className}
      />
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | head -20`
Expected: Clean

- [ ] **Step 3: Commit**

```bash
git add src/components/dnd/draggable-repo-card.tsx
git commit -m "feat(dnd): add DraggableRepoCard wrapper with click suppression"
```

---

### Task 5: Wire DraggableRepoCard into Dashboard

**Files:**
- Modify: `src/app/(dashboard)/dashboard-client.tsx`

- [ ] **Step 1: Read dashboard-client.tsx and find RepoCard usage**

Find the section where `RepoCard` is rendered in the grid (around lines 503-527 based on exploration). The pattern is:
```tsx
<RepoCard repo={repo} onViewerOpen={handleViewerOpen} />
```

- [ ] **Step 2: Add import and replace**

Add import at top:
```tsx
import { DraggableRepoCard } from "@/components/dnd/draggable-repo-card";
```

Replace each `<RepoCard repo={repo} onViewerOpen={handleViewerOpen} />` with:
```tsx
<DraggableRepoCard repo={repo} source="dashboard" onViewerOpen={handleViewerOpen} />
```

Keep the surrounding `<div>` wrapper with checkbox overlay and project button intact -- `DraggableRepoCard` goes where `RepoCard` was.

- [ ] **Step 3: Verify TypeScript compiles and dashboard loads**

Run: `npx tsc --noEmit 2>&1 | head -20`
Expected: Clean. Manually verify dashboard renders and cards are draggable (they should show grab cursor on hover and produce a mini overlay when dragged).

- [ ] **Step 4: Commit**

```bash
git add src/app/\(dashboard\)/dashboard-client.tsx
git commit -m "feat(dnd): make dashboard repo cards draggable"
```

---

### Task 6: Wire DraggableRepoCard into All Repos

**Files:**
- Modify: `src/app/(dashboard)/repos/all-repos-client.tsx`

- [ ] **Step 1: Read all-repos-client.tsx and find RepoCard/RepoGrid usage**

The page uses `<RepoGrid>` which internally renders `<RepoCard>`. Check if `RepoGrid` is a shared component or inline. If shared, check its file.

- [ ] **Step 2: Replace RepoCard with DraggableRepoCard**

If `RepoGrid` renders cards directly, modify it to accept a `source` prop and use `DraggableRepoCard`. If the cards are rendered inline in all-repos-client.tsx, replace there instead.

Add import:
```tsx
import { DraggableRepoCard } from "@/components/dnd/draggable-repo-card";
```

Replace `<RepoCard repo={repo} onViewerOpen={...} />` with:
```tsx
<DraggableRepoCard repo={repo} source="repos" onViewerOpen={...} />
```

- [ ] **Step 3: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | head -20`

- [ ] **Step 4: Commit**

```bash
git add src/app/\(dashboard\)/repos/
git commit -m "feat(dnd): make All Repos page cards draggable"
```

---

### Task 7: Wire DraggableRepoCard into Trending

**Files:**
- Modify: `src/app/(dashboard)/trending/trending-client.tsx`

- [ ] **Step 1: Read trending-client.tsx and find RepoCard usage**

Cards are rendered via `recommendationToRepoCardData()` conversion, then `<RepoCard repo={cardData} onViewerOpen={handleCardClick} />`.

- [ ] **Step 2: Replace with DraggableRepoCard**

Add import:
```tsx
import { DraggableRepoCard } from "@/components/dnd/draggable-repo-card";
```

Replace `<RepoCard repo={cardData} onViewerOpen={handleCardClick} ... />` with:
```tsx
<DraggableRepoCard repo={cardData} source="trending" onViewerOpen={handleCardClick} />
```

Note: the `className` prop on RepoCard may need to move to the DraggableRepoCard wrapper or stay on the inner RepoCard -- check the existing usage.

- [ ] **Step 3: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | head -20`

- [ ] **Step 4: Commit**

```bash
git add src/app/\(dashboard\)/trending/trending-client.tsx
git commit -m "feat(dnd): make Trending page cards draggable"
```

---

### Task 8: Wire DraggableRepoCard into Scout Chat

**Files:**
- Modify: `src/components/scout/scout-chat.tsx`

- [ ] **Step 1: Read scout-chat.tsx and find where repo cards render**

Scout renders repo suggestions inline in chat messages using `suggestionToCardData` from `@/lib/card-adapters`.

- [ ] **Step 2: Replace with DraggableRepoCard**

Add import:
```tsx
import { DraggableRepoCard } from "@/components/dnd/draggable-repo-card";
```

Replace `<RepoCard repo={cardData} onViewerOpen={...} />` with:
```tsx
<DraggableRepoCard repo={cardData} source="scout" onViewerOpen={...} />
```

Scout cards render inside chat message containers. The draggable wrapper must not break the chat flow layout. If the card is inside a flex/grid chat bubble, ensure the wrapper div doesn't add unwanted spacing.

- [ ] **Step 3: Verify TypeScript compiles and Scout chat still renders correctly**

Run: `npx tsc --noEmit 2>&1 | head -20`

- [ ] **Step 4: Commit**

```bash
git add src/components/scout/scout-chat.tsx
git commit -m "feat(dnd): make Scout chat repo cards draggable"
```

---

## Chunk 3: Sidebar Drop Targets

### Task 9: DroppableSidebarItem Component

**Files:**
- Create: `src/components/dnd/droppable-sidebar-item.tsx`

- [ ] **Step 1: Create the droppable wrapper**

```tsx
// src/components/dnd/droppable-sidebar-item.tsx
"use client";

import { type ReactNode } from "react";
import { useDroppable } from "@dnd-kit/core";
import { useDragDropContext } from "./drag-drop-provider";

interface DroppableSidebarItemProps {
  id: string;
  name?: string;
  children: ReactNode;
  className?: string;
}

export function DroppableSidebarItem({
  id,
  name,
  children,
  className,
}: DroppableSidebarItemProps) {
  const { isDraggingRepo } = useDragDropContext();
  const { isOver, setNodeRef } = useDroppable({ id, data: { name } });

  // Only show drop styling when a repo card is being dragged
  const dropStyles = isDraggingRepo
    ? isOver
      ? "ring-2 ring-primary bg-primary/10 rounded-md"
      : "ring-1 ring-dashed ring-primary/30 rounded-md"
    : "";

  return (
    <div ref={setNodeRef} className={`${dropStyles} ${className ?? ""}`}>
      {children}
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | head -20`

- [ ] **Step 3: Commit**

```bash
git add src/components/dnd/droppable-sidebar-item.tsx
git commit -m "feat(dnd): add DroppableSidebarItem with highlight styles"
```

---

### Task 10: Auto-Expand Hook

**Files:**
- Create: `src/components/dnd/use-auto-expand.ts`

- [ ] **Step 1: Create the hook**

```typescript
// src/components/dnd/use-auto-expand.ts
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useDragDropContext } from "./drag-drop-provider";

/**
 * Manages auto-expand behavior for sidebar sections during drag.
 * Returns whether the section should be expanded due to drag hover,
 * and an onDragOver callback to attach to the parent droppable.
 */
export function useAutoExpand(isCurrentlyExpanded: boolean) {
  const { isDraggingRepo } = useDragDropContext();
  const [autoExpanded, setAutoExpanded] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Reset auto-expand when drag ends
  useEffect(() => {
    if (!isDraggingRepo && autoExpanded) {
      setAutoExpanded(false);
    }
  }, [isDraggingRepo, autoExpanded]);

  // Clean up timer on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleDragHoverStart = useCallback(() => {
    if (isCurrentlyExpanded || autoExpanded) return;
    timerRef.current = setTimeout(() => {
      setAutoExpanded(true);
    }, 500);
  }, [isCurrentlyExpanded, autoExpanded]);

  const handleDragHoverEnd = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  return {
    shouldExpand: isCurrentlyExpanded || autoExpanded,
    handleDragHoverStart,
    handleDragHoverEnd,
  };
}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | head -20`

- [ ] **Step 3: Commit**

```bash
git add src/components/dnd/use-auto-expand.ts
git commit -m "feat(dnd): add useAutoExpand hook for sidebar drag hover"
```

---

### Task 11: Wire Drop Targets into Sidebar

**Files:**
- Modify: `src/components/layout/sidebar.tsx`

This is the most complex modification. The sidebar needs:
1. `DroppableSidebarItem` wrappers on Collections parent, each collection sub-item, Projects parent, each project sub-item, and Security
2. Auto-expand logic on Collections and Projects parents
3. The existing DnD reorder contexts remain nested inside

- [ ] **Step 1: Read current sidebar.tsx to understand exact structure**

Focus on the Collections section (around line 407-474), Projects section (around line 476-543), and the `navItemsAfter` section where Security lives.

- [ ] **Step 2: Add imports**

```tsx
import { DroppableSidebarItem } from "@/components/dnd/droppable-sidebar-item";
import { useAutoExpand } from "@/components/dnd/use-auto-expand";
import { DROPPABLE_IDS } from "@/components/dnd/types";
import { useDragDropContext } from "@/components/dnd/drag-drop-provider";
```

- [ ] **Step 3: Add auto-expand hooks in the Sidebar component body**

After the existing state declarations:
```tsx
const collectionsAutoExpand = useAutoExpand(collectionsExpanded);
const projectsAutoExpand = useAutoExpand(projectsExpanded);
const { isDraggingRepo } = useDragDropContext();
```

- [ ] **Step 4: Wrap Collections parent with DroppableSidebarItem**

Wrap the `<SidebarMenuItem>` for Collections:
```tsx
<DroppableSidebarItem id={DROPPABLE_IDS.collectionParent}>
  <SidebarMenuItem
    onMouseEnter={isDraggingRepo ? collectionsAutoExpand.handleDragHoverStart : undefined}
    onMouseLeave={isDraggingRepo ? collectionsAutoExpand.handleDragHoverEnd : undefined}
  >
    {/* existing Collections SidebarMenuButton */}
  </SidebarMenuItem>
</DroppableSidebarItem>
```

Replace `collectionsExpanded` references in the expand/collapse JSX with `collectionsAutoExpand.shouldExpand` for the sub-item visibility condition. Keep the manual chevron toggle using the original `collectionsExpanded` state.

- [ ] **Step 5: Wrap each collection sub-item with DroppableSidebarItem**

Inside `SortableCollectionItem` or at the map level, wrap each collection with (pass `name` for toast messages):
```tsx
<DroppableSidebarItem id={DROPPABLE_IDS.collection(collection.id)} name={collection.name}>
  <SortableCollectionItem ... />
</DroppableSidebarItem>
```

- [ ] **Step 6: Repeat steps 4-5 for Projects**

Same pattern: wrap Projects parent with `DROPPABLE_IDS.projectParent`, wrap each project sub-item with `DROPPABLE_IDS.project(project.id)` and `name={project.name}`.

- [ ] **Step 7: Wrap Security with DroppableSidebarItem**

Find the Security nav item in `navItemsAfter` rendering. Since `navItemsAfter` is rendered in a `.map()`, Security needs to be pulled out and wrapped individually. Alternatively, conditionally wrap only the Security item inside the map:

```tsx
{navItemsAfter.map((item) => {
  const Icon = item.icon;
  const isActive = pathname.startsWith(item.href);
  const menuItem = (
    <SidebarMenuItem key={item.href}>
      <SidebarMenuButton asChild isActive={isActive} tooltip={item.label}>
        <Link href={item.href}><Icon /><span>{item.label}</span></Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );

  if (item.href === "/security") {
    return (
      <DroppableSidebarItem key={item.href} id={DROPPABLE_IDS.security}>
        {menuItem}
      </DroppableSidebarItem>
    );
  }
  return menuItem;
})}
```

- [ ] **Step 8: Verify TypeScript compiles and sidebar still renders/reorders correctly**

Run: `npx tsc --noEmit 2>&1 | head -20`
Manually verify: sidebar renders, collections/projects expand/collapse, reorder still works, drop target highlights appear when dragging a card from dashboard.

- [ ] **Step 9: Commit**

```bash
git add src/components/layout/sidebar.tsx
git commit -m "feat(dnd): wire sidebar drop targets with auto-expand"
```

---

## Chunk 4: Drop Handling & API

### Task 12: Import-Single API Endpoint

**Files:**
- Create: `src/app/api/repos/import-single/route.ts`

- [ ] **Step 1: Read existing import logic for patterns**

Check `src/app/api/repos/route.ts` and `src/app/api/repos/import/route.ts` to understand how repos are created in the DB and how GitHub API calls are made (Octokit usage, auth patterns).

- [ ] **Step 2: Create the endpoint**

```typescript
// src/app/api/repos/import-single/route.ts
import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";
import { prisma } from "@/lib/prisma";

export const POST = withGitHubSession(
  async (req: NextRequest, octokit, session) => {
    const { fullName, star } = await req.json();

    if (!fullName || typeof fullName !== "string") {
      return NextResponse.json({ error: "fullName is required" }, { status: 400 });
    }

    const [owner, name] = fullName.split("/");
    if (!owner || !name) {
      return NextResponse.json({ error: "Invalid fullName format" }, { status: 400 });
    }

    // Check if repo already exists for this user
    const existing = await prisma.repo.findFirst({
      where: { userId: session.user.id, owner, name },
    });
    if (existing) {
      return NextResponse.json({
        id: existing.id,
        fullName: `${existing.owner}/${existing.name}`,
        name: existing.name,
        owner: existing.owner,
      });
    }

    // Fetch repo metadata from GitHub
    const { data: ghRepo } = await octokit.rest.repos.get({ owner, repo: name });

    // Star if requested
    if (star) {
      try {
        await octokit.rest.activity.starRepoForAuthenticatedUser({ owner, repo: name });
      } catch {
        // Non-fatal: repo still gets imported even if starring fails
      }
    }

    // Create repo record
    const repo = await prisma.repo.create({
      data: {
        userId: session.user.id,
        name: ghRepo.name,
        owner: ghRepo.owner.login,
        fullName: ghRepo.full_name,
        description: ghRepo.description,
        url: ghRepo.html_url,
        language: ghRepo.language,
        stargazersCount: ghRepo.stargazers_count,
        forksCount: ghRepo.forks_count,
        isFork: ghRepo.fork,
        source: "star",
        lastActivityAt: ghRepo.pushed_at ? new Date(ghRepo.pushed_at) : null,
      },
    });

    return NextResponse.json(
      { id: repo.id, fullName: repo.fullName, name: repo.name, owner: repo.owner },
      { status: 201 }
    );
  }
);
```

**Note:** The exact Prisma field names may vary -- check the `Repo` model in `prisma/schema.prisma` and adjust accordingly. The `withGitHubSession` wrapper provides `octokit` and `session` (same pattern used by other GitHub API routes).

- [ ] **Step 3: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | head -20`

- [ ] **Step 4: Commit**

```bash
git add src/app/api/repos/import-single/route.ts
git commit -m "feat(dnd): add import-single API for external repo star+import"
```

---

### Task 13: Drop Handler Logic in DragDropProvider

**Files:**
- Modify: `src/components/dnd/drag-drop-provider.tsx`

- [ ] **Step 1: Add drop execution logic**

Replace the simple `setPendingDrop` in `handleDragEnd` with actual execution logic. Add these imports and helpers:

```tsx
import { useToast } from "@/components/ui/toast";
import { useRouter } from "next/navigation";
```

Add a `handleDrop` function that:
1. If `isExternal`: calls `/api/repos/import-single` to get DB ID
2. Based on target type:
   - **collection with ID**: calls `POST /api/repos/{repoId}/collections`
   - **project with ID**: calls `POST /api/projects/{projectId}/repos`
   - **security**: navigates to `/security?newReport={fullName}`
   - **collection/project parent (no ID)**: sets `pendingDrop` for the picker dialog
3. Shows toast on success/failure
4. Dispatches `collections-changed` or `projects-changed` events

```tsx
const { showToast } = useToast();
const router = useRouter();

const executeDrop = useCallback(async (repo: RepoDragData, target: DropTarget) => {
  let repoId = repo.repoId;

  // Import external repo first
  if (repo.isExternal) {
    try {
      const res = await fetch("/api/repos/import-single", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName: repo.fullName, star: true }),
      });
      if (!res.ok) throw new Error("Import failed");
      const imported = await res.json();
      repoId = imported.id;
    } catch {
      showToast({ type: "error", message: `Failed to save ${repo.name}` });
      return;
    }
  }

  if (target.type === "security") {
    router.push(`/security?newReport=${encodeURIComponent(repo.fullName)}`);
    return;
  }

  if (target.type === "collection" && target.id) {
    try {
      const res = await fetch(`/api/repos/${repoId}/collections`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ collectionId: target.id }),
      });
      if (res.status === 409) {
        showToast({ type: "info", message: `${repo.name} already in ${target.name ?? "collection"}` });
        return;
      }
      if (!res.ok) throw new Error();
      window.dispatchEvent(new Event("collections-changed"));
      const targetId = target.id;
      showToast({
        type: "success",
        message: `Added ${repo.name} to ${target.name ?? "collection"}`,
        action: {
          label: "Undo",
          onClick: async () => {
            await fetch(`/api/repos/${repoId}/collections?collectionId=${targetId}`, { method: "DELETE" });
            window.dispatchEvent(new Event("collections-changed"));
          },
        },
      });
    } catch {
      showToast({ type: "error", message: `Failed to add ${repo.name}` });
    }
    return;
  }

  if (target.type === "project" && target.id) {
    try {
      const res = await fetch(`/api/projects/${target.id}/repos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repoId, status: "evaluating" }),
      });
      if (res.status === 409) {
        showToast({ type: "info", message: `${repo.name} already in ${target.name ?? "project"}` });
        return;
      }
      if (!res.ok) throw new Error();
      window.dispatchEvent(new Event("projects-changed"));
      showToast({
        type: "success",
        message: `Added ${repo.name} to ${target.name ?? "project"}`,
      });
    } catch {
      showToast({ type: "error", message: `Failed to add ${repo.name}` });
    }
    return;
  }

  // Parent label drop (no target.id) -- set pending for picker
  setPendingDrop({ repo: { ...repo, repoId }, target });
}, [router, showToast]);
```

Update `handleDragEnd` to call `executeDrop` for specific targets or `setPendingDrop` for parent labels:

```tsx
const handleDragEnd = useCallback((event: DragEndEvent) => {
  const data = event.active.data.current as RepoDragData | undefined;
  setActiveData(null);

  if (data?.type !== "repo-card" || !event.over) return;

  const target = parseDroppableId(event.over.id as string);
  if (!target) return;

  // Read target name from droppable data (set by DroppableSidebarItem)
  target.name = (event.over.data.current as any)?.name;

  if (target.id || target.type === "security") {
    executeDrop(data, target);
  } else {
    setPendingDrop({ repo: data, target });
  }
}, [executeDrop]);
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | head -20`

- [ ] **Step 3: Commit**

```bash
git add src/components/dnd/drag-drop-provider.tsx
git commit -m "feat(dnd): add drop handler logic with import, API calls, and toasts"
```

---

### Task 14: DropPickerDialog

**Files:**
- Create: `src/components/dnd/drop-picker-dialog.tsx`

- [ ] **Step 1: Create the picker dialog**

This dialog opens when the user drops on "Collections" or "Projects" parent label. It shows a searchable list of items and a "Create new" option.

```tsx
// src/components/dnd/drop-picker-dialog.tsx
"use client";

import { useCallback, useEffect, useState } from "react";
import { useDragDropContext } from "./drag-drop-provider";
import { useToast } from "@/components/ui/toast";
import type { DropTarget } from "./types";

interface PickerItem {
  id: string;
  name: string;
}

export function DropPickerDialog() {
  const { pendingDrop, clearPendingDrop } = useDragDropContext();
  const { showToast } = useToast();
  const [items, setItems] = useState<PickerItem[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");

  const isOpen = pendingDrop !== null && !pendingDrop.target.id && pendingDrop.target.type !== "security";
  const targetType = pendingDrop?.target.type;

  // Fetch items when dialog opens
  useEffect(() => {
    if (!isOpen || !targetType) return;
    const endpoint = targetType === "collection" ? "/api/collections" : "/api/projects";
    fetch(endpoint)
      .then((r) => r.json())
      .then((data) => setItems(data.map((d: any) => ({ id: d.id, name: d.name }))))
      .catch(() => setItems([]));
  }, [isOpen, targetType]);

  const handleSelect = useCallback(
    async (item: PickerItem) => {
      if (!pendingDrop) return;
      setLoading(true);

      let repoId = pendingDrop.repo.repoId;
      if (pendingDrop.repo.isExternal) {
        try {
          const res = await fetch("/api/repos/import-single", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ fullName: pendingDrop.repo.fullName, star: true }),
          });
          if (!res.ok) throw new Error();
          const imported = await res.json();
          repoId = imported.id;
        } catch {
          showToast({ type: "error", message: `Failed to save ${pendingDrop.repo.name}` });
          setLoading(false);
          clearPendingDrop();
          return;
        }
      }

      try {
        if (targetType === "collection") {
          const res = await fetch(`/api/repos/${repoId}/collections`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ collectionId: item.id }),
          });
          if (res.status === 409) {
            showToast({ type: "info", message: `${pendingDrop.repo.name} already in ${item.name}` });
          } else if (!res.ok) {
            throw new Error();
          } else {
            window.dispatchEvent(new Event("collections-changed"));
            showToast({ type: "success", message: `Added ${pendingDrop.repo.name} to ${item.name}` });
          }
        } else {
          const res = await fetch(`/api/projects/${item.id}/repos`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ repoId, status: "evaluating" }),
          });
          if (res.status === 409) {
            showToast({ type: "info", message: `${pendingDrop.repo.name} already in ${item.name}` });
          } else if (!res.ok) {
            throw new Error();
          } else {
            window.dispatchEvent(new Event("projects-changed"));
            showToast({ type: "success", message: `Added ${pendingDrop.repo.name} to ${item.name}` });
          }
        }
      } catch {
        showToast({ type: "error", message: `Failed to add ${pendingDrop.repo.name}` });
      }

      setLoading(false);
      clearPendingDrop();
      setSearch("");
    },
    [pendingDrop, clearPendingDrop, showToast, targetType]
  );

  const handleCreate = useCallback(async () => {
    if (!newName.trim() || !targetType) return;
    setCreating(true);
    try {
      const endpoint = targetType === "collection" ? "/api/collections" : "/api/projects";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName.trim() }),
      });
      if (!res.ok) throw new Error();
      const created = await res.json();
      // Auto-select the newly created item (adds the repo to it)
      await handleSelect({ id: created.id, name: created.name });
      setNewName("");
    } catch {
      showToast({ type: "error", message: `Failed to create ${targetType}` });
    }
    setCreating(false);
  }, [newName, targetType, handleSelect, showToast]);

  if (!isOpen) return null;

  const filtered = items.filter((i) =>
    i.name.toLowerCase().includes(search.toLowerCase())
  );
  const label = targetType === "collection" ? "Collection" : "Project";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-xl border border-border bg-card p-4 shadow-xl">
        <h3 className="text-sm font-semibold text-foreground mb-3">
          Add to {label}
        </h3>
        <input
          type="text"
          placeholder="Search..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm text-foreground placeholder:text-muted-foreground mb-2 outline-none focus:ring-1 focus:ring-primary"
          autoFocus
        />
        <div className="max-h-60 overflow-y-auto space-y-1">
          {filtered.map((item) => (
            <button
              key={item.id}
              onClick={() => handleSelect(item)}
              disabled={loading}
              className="w-full rounded-md px-3 py-2 text-left text-sm text-foreground hover:bg-primary/10 transition-colors disabled:opacity-50"
            >
              {item.name}
            </button>
          ))}
          {filtered.length === 0 && (
            <p className="text-xs text-muted-foreground px-3 py-2">
              No {label.toLowerCase()}s found
            </p>
          )}
        </div>
        <div className="mt-3 border-t border-border pt-3">
          <div className="flex gap-2">
            <input
              type="text"
              placeholder={`New ${label.toLowerCase()} name...`}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleCreate()}
              className="flex-1 rounded-md border border-border bg-background px-2 py-1 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:ring-1 focus:ring-primary"
            />
            <button
              onClick={handleCreate}
              disabled={!newName.trim() || creating}
              className="rounded-md bg-primary/10 px-3 py-1 text-xs font-medium text-primary hover:bg-primary/20 disabled:opacity-50"
            >
              Create
            </button>
          </div>
        </div>
        <div className="mt-2 flex justify-end">
          <button
            onClick={() => { clearPendingDrop(); setSearch(""); setNewName(""); }}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Add DropPickerDialog to DragDropProvider render**

In `drag-drop-provider.tsx`, import and render `DropPickerDialog` inside the provider:

```tsx
import { DropPickerDialog } from "./drop-picker-dialog";

// Inside the return JSX, after DragOverlay:
<DropPickerDialog />
```

- [ ] **Step 3: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | head -20`

- [ ] **Step 4: Commit**

```bash
git add src/components/dnd/drop-picker-dialog.tsx src/components/dnd/drag-drop-provider.tsx
git commit -m "feat(dnd): add DropPickerDialog for parent label drops"
```

---

## Chunk 5: Security Integration & Polish

### Task 15: Security Page newReport Query Param

**Files:**
- Modify: `src/app/(dashboard)/security/security-reports-client.tsx`
- Modify: `src/components/security/new-report-dialog.tsx`

- [ ] **Step 1: Read security-reports-client.tsx to understand current dialog state**

Find where `dialogOpen` state is declared and where `NewReportDialog` is rendered.

- [ ] **Step 2: Add query param reading**

In `security-reports-client.tsx`, add:

```tsx
import { useSearchParams, useRouter } from "next/navigation";

// Inside the component:
const searchParams = useSearchParams();
const router = useRouter();

// After existing state declarations:
useEffect(() => {
  const newReport = searchParams.get("newReport");
  if (newReport) {
    setDialogOpen(true);
    // Clear the param so refresh doesn't re-trigger
    router.replace("/security");
  }
}, [searchParams, router]);
```

- [ ] **Step 3: Pass default repo name to NewReportDialog**

Add a `defaultRepoName` prop:
```tsx
<NewReportDialog
  open={dialogOpen}
  onClose={() => setDialogOpen(false)}
  onSubmit={handleSubmit}
  defaultPreset={defaultPreset}
  defaultRepoName={searchParams.get("newReport") ?? undefined}
/>
```

- [ ] **Step 4: Update NewReportDialog to accept defaultRepoName**

In `src/components/security/new-report-dialog.tsx`:

Add to `NewReportDialogProps`:
```tsx
defaultRepoName?: string;
```

In the component, use it to pre-fill the repo search:
```tsx
const [repoSearch, setRepoSearch] = useState(defaultRepoName ?? "");
```

And auto-select if there's a matching vault repo. Add a `useEffect`:
```tsx
useEffect(() => {
  if (defaultRepoName && vaultRepos.length > 0) {
    const match = vaultRepos.find(
      (r) => r.fullName.toLowerCase() === defaultRepoName.toLowerCase()
    );
    if (match) {
      setSelectedRepo(match);
    }
  }
}, [defaultRepoName, vaultRepos]);
```

- [ ] **Step 5: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | head -20`

- [ ] **Step 6: Commit**

```bash
git add src/app/\(dashboard\)/security/security-reports-client.tsx src/components/security/new-report-dialog.tsx
git commit -m "feat(dnd): security page reads newReport query param and pre-fills dialog"
```

---

### Task 16: End-to-End Manual Testing

- [ ] **Step 1: Test Dashboard -> Collection sub-item drop**

Drag a card from Dashboard, hover over Collections (should auto-expand after 500ms), drop on a specific collection. Verify toast shows, sidebar count updates.

- [ ] **Step 2: Test Dashboard -> Collections parent label drop**

Drop on the "Collections" label itself. Verify picker dialog opens, select a collection, verify repo added.

- [ ] **Step 3: Test Dashboard -> Project drop**

Same flow as collections but for projects. Verify repo added with "evaluating" status.

- [ ] **Step 4: Test Dashboard -> Security drop**

Drop on Security. Verify navigation to `/security?newReport=...`, dialog opens with repo pre-filled.

- [ ] **Step 5: Test Trending -> Collection drop (external repo)**

Drag a trending repo to a collection. Verify: repo is starred on GitHub, imported to DB, added to collection. Check `source: "star"` in DB.

- [ ] **Step 6: Test sidebar reorder still works**

Expand Collections, drag to reorder. Verify reorder works and does NOT trigger a "repo drop" action.

- [ ] **Step 7: Test click-through still works**

Click a repo card (without dragging). Verify the viewer/detail panel opens normally.

- [ ] **Step 8: Test collapsed sidebar**

Collapse the sidebar, drag a card over the icon-only Collection/Project. Verify picker dialog opens.

- [ ] **Step 9: Commit any fixes**

```bash
git add -A
git commit -m "fix(dnd): adjustments from manual testing"
```
