---
title: "DOM Hit-Testing for Drag-and-Drop"
aliases: [elementsFromPoint, manual-hit-testing, data-drop-id]
tags: [dnd-kit, drag-and-drop, dom-api, browser]
sources:
  - "daily/2026-04-09.md"
created: 2026-04-09
updated: 2026-04-09
---

# DOM Hit-Testing for Drag-and-Drop

When dnd-kit's built-in droppable registration model cannot represent the desired drop target structure — particularly due to nested `DndContext` isolation — manual DOM hit-testing via `document.elementsFromPoint()` provides a pragmatic escape hatch. Elements are annotated with `data-drop-id` and `data-drop-name` attributes, and the drag handler queries the DOM directly to determine what the pointer is over.

## Key Points

- `document.elementsFromPoint(x, y)` returns all elements at a given coordinate, ordered front-to-back, enabling precise drop target resolution
- Drop targets are identified via `data-drop-id` and `data-drop-name` attributes rather than dnd-kit's `useDroppable` registration
- Hit-testing is performed during `onDragMove` (for hover feedback) and `onDragEnd` (for drop resolution) callbacks on the top-level `DndContext`
- Visual hover feedback uses a `data-drop-hover="true"` attribute managed by the provider, with a global CSS rule for styling
- This approach completely bypasses dnd-kit's collision detection system for cross-context drop targeting while still using dnd-kit for the core drag mechanics

## Details

The implementation pattern involves three parts: annotation, detection, and feedback. Drop target elements render with `data-drop-id` (unique identifier) and `data-drop-name` (display name) attributes. During drag operations, the `onDragMove` callback in the top-level `DndContext` provider calls `document.elementsFromPoint()` with the current pointer coordinates and scans the returned elements for ones carrying `data-drop-id`. The first match (topmost in z-order) is the current drop target.

For visual feedback, the provider maintains a reference to the currently hovered drop target element and sets `data-drop-hover="true"` on it. A global CSS rule like `[data-drop-hover="true"] { background: var(--drop-highlight); }` provides the hover highlight. When the pointer moves to a different target or the drag ends, the attribute is removed from the previous element and optionally set on the new one. This attribute-based approach avoids per-component re-renders for hover state changes.

On `onDragEnd`, the same hit-testing determines the final drop target. The handler reads `data-drop-id` and `data-drop-name` from the target element and dispatches the appropriate action (e.g., adding a repo to a collection). This sidesteps the nested `DndContext` isolation problem entirely because it operates on the DOM level rather than through dnd-kit's React-based droppable registry.

## Related Concepts

- [[concepts/dnd-kit-nested-droppable-contexts]] - The registration isolation problem that necessitates DOM hit-testing
- [[concepts/dnd-kit-pointer-capture]] - Pointer capture behavior that requires using dnd-kit callbacks rather than native mouse events for triggering hit tests

## Sources

- [[daily/2026-04-09.md]] - Implemented as the solution to sub-item drop targeting in sidebar collections/projects where nested DndContexts prevented useDroppable registration in the top-level context
