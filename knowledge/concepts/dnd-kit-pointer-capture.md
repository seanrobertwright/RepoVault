---
title: "dnd-kit Pointer Capture During Drag"
aliases: [dnd-kit-mouse-events, pointer-capture-drag]
tags: [dnd-kit, drag-and-drop, react, browser-events]
sources:
  - "daily/2026-04-09.md"
created: 2026-04-09
updated: 2026-04-09
---

# dnd-kit Pointer Capture During Drag

When a drag operation is active in dnd-kit, the library captures pointer events on the dragged element. This means native browser events like `onMouseEnter` and `onMouseLeave` do not fire reliably on other elements while a drag is in progress. Any feature that depends on hover detection during a drag — such as auto-expanding a sidebar section — must use dnd-kit's own event system instead of native mouse events.

## Key Points

- dnd-kit captures the pointer during drag operations, preventing native mouse enter/leave events from firing on other DOM elements
- `onDragOver` and `onDragMove` from dnd-kit's `DndContext` fire reliably during drags and should be used instead of native hover events
- Auto-expand-on-hover features should be implemented via `onDragOver` with a timer (e.g., 500ms delay) rather than `onMouseEnter`
- The `useAutoExpand` hook pattern (based on native mouse events) is unsuitable for dnd-kit drag scenarios and should be replaced with provider-level state management

## Details

The root cause is that dnd-kit uses the Pointer Events API's `setPointerCapture()` during drag operations. Once pointer capture is set on an element, all subsequent pointer events are directed to that element regardless of the cursor's actual position. This is standard browser behavior designed to make drag operations smooth, but it has the side effect of suppressing `mouseenter`, `mouseleave`, `pointerenter`, and `pointerleave` events on other elements.

The practical solution is to move hover-detection logic into dnd-kit's own event callbacks. The `onDragOver` callback on `DndContext` receives information about which droppable the pointer is currently over, making it possible to implement auto-expand behavior by tracking which droppable has been hovered and for how long. A common pattern is to store the hovered droppable ID and a timestamp in the drag context provider, then trigger expansion after a configurable delay.

For visual hover feedback (e.g., highlighting a drop target), a global CSS approach using `data-*` attributes managed by the provider avoids the need for per-component state. The provider sets `data-drop-hover="true"` on the relevant DOM element during `onDragMove` and clears it on `onDragEnd` or when the hover target changes.

## Related Concepts

- [[concepts/dnd-kit-nested-droppable-contexts]] - Nested DndContext isolation compounds the pointer capture problem
- [[concepts/dom-hit-testing-drag-drop]] - The DOM hit-testing escape hatch used when dnd-kit's droppable model doesn't fit

## Sources

- [[daily/2026-04-09.md]] - Discovered during investigation of auto-expand failures in sidebar drag-and-drop; `onMouseEnter`/`onMouseLeave` were not firing during dnd-kit drags
