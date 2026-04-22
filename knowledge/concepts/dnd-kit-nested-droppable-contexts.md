---
title: "dnd-kit Nested DndContext Droppable Isolation"
aliases: [nested-dnd-context, useDroppable-registration, droppable-context-isolation]
tags: [dnd-kit, drag-and-drop, react, component-architecture]
sources:
  - "daily/2026-04-09.md"
created: 2026-04-09
updated: 2026-04-09
---

# dnd-kit Nested DndContext Droppable Isolation

In dnd-kit, `useDroppable` always registers with the nearest `DndContext` in the React component tree. When an application uses nested `DndContext` providers — commonly for independent reorder functionality within sections — droppables registered inside the inner context are invisible to the outer (top-level) context. This creates isolated droppable registries that cannot interact across context boundaries.

## Key Points

- `useDroppable` registers with the nearest `DndContext` ancestor in the React tree, not the DOM tree
- Nested `DndContext` providers (e.g., for section-level reordering) create isolated droppable registries
- Droppables inside a nested context are invisible to drag operations managed by the parent context
- `createPortal` does not solve this — React hook context follows the React tree, not DOM placement
- Hidden droppable divs don't work with `pointerWithin` collision detection because it relies on physical bounding rects

## Details

A common architectural pattern in complex drag-and-drop UIs is to have a top-level `DndContext` managing cross-section operations (e.g., dragging a repo into a collection) and nested `DndContext` providers managing intra-section reordering (e.g., reordering items within a collection). This creates a problem: when a user drags an item managed by the top-level context, sub-items inside nested contexts cannot act as drop targets because their `useDroppable` registrations exist in the inner context's registry, not the outer one.

Several approaches that seem like they should work do not. Using `createPortal` to render a droppable in a different DOM location does not change the React context it accesses — the hook still registers with whatever `DndContext` is its ancestor in the React tree. Placing hidden droppable divs at the top level fails because dnd-kit's `pointerWithin` collision detection strategy needs actual bounding rectangles to test against; zero-size or hidden elements produce no usable rects.

The fundamental constraint is that dnd-kit's droppable registration model assumes a single flat registry per context. When the application's component hierarchy requires multiple contexts for different drag-and-drop behaviors, the registries become siloed by design. The recommended escape hatch is to bypass dnd-kit's droppable system entirely for cross-context drop targeting and use manual DOM hit-testing instead.

## Related Concepts

- [[concepts/dnd-kit-pointer-capture]] - Pointer capture during drag compounds this problem by also breaking native hover detection
- [[concepts/dom-hit-testing-drag-drop]] - The DOM hit-testing technique used to work around nested context isolation

## Sources

- [[daily/2026-04-09.md]] - Discovered when sub-items in collections/projects couldn't be targeted as drop zones; `useDroppable` registered in nested reorder contexts were invisible to the top-level drag context
