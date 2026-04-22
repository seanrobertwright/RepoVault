---
title: "Connection: dnd-kit Pointer Capture and Nested Context Isolation"
connects:
  - "concepts/dnd-kit-pointer-capture"
  - "concepts/dnd-kit-nested-droppable-contexts"
  - "concepts/dom-hit-testing-drag-drop"
sources:
  - "daily/2026-04-09.md"
created: 2026-04-09
updated: 2026-04-09
---

# Connection: dnd-kit Pointer Capture and Nested Context Isolation

## The Connection

Two independent dnd-kit constraints — pointer capture suppressing native mouse events, and nested `DndContext` providers creating isolated droppable registries — combine to eliminate both the obvious and fallback approaches to implementing hover-triggered behavior during drag operations. The intersection of these constraints makes manual DOM hit-testing the only viable solution.

## Key Insight

Each problem in isolation has a simpler fix. If only pointer capture were the issue, one could register droppables in the top-level context and use `onDragOver` for hover detection. If only nested context isolation were the issue, one could use native mouse events on DOM elements to detect hover. But when both constraints apply simultaneously — droppables can't register in the top-level context AND native mouse events don't fire — neither the dnd-kit path nor the native DOM event path works. This forces the solution into a third approach: using dnd-kit's drag callbacks (which do fire reliably) combined with raw DOM queries (`document.elementsFromPoint()`) that bypass dnd-kit's droppable registry entirely.

## Evidence

In the RepoVault sidebar, the top-level `DndContext` manages cross-section drag (e.g., repo into collection) while nested `DndContext` providers handle intra-section reorder. When a user drags a repo over a collapsed collection:

1. **Native mouse events don't fire** (pointer capture) — so `onMouseEnter`-based auto-expand fails
2. **Sub-item useDroppable is invisible** (nested context isolation) — so `onDragOver` from the top-level context never reports the sub-items
3. **DOM hit-testing works** — `onDragMove` fires reliably from the top-level context, and `document.elementsFromPoint()` can find elements regardless of which `DndContext` they belong to

The final architecture uses dnd-kit for drag lifecycle management and DOM attributes + hit-testing for cross-context drop targeting.

## Related Concepts

- [[concepts/dnd-kit-pointer-capture]]
- [[concepts/dnd-kit-nested-droppable-contexts]]
- [[concepts/dom-hit-testing-drag-drop]]
