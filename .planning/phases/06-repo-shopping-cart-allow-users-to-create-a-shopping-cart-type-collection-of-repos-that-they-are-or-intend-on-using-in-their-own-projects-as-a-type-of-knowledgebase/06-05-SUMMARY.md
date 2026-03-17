---
phase: 06-repo-shopping-cart
plan: 05
subsystem: ui
tags: [dnd-kit, react-resizable-panels, drag-and-drop, split-view]

requires:
  - phase: 06-03
    provides: Project detail page with repo cards and inline editing
  - phase: 06-04
    provides: Add to Project button and repo card rendering
provides:
  - Resizable split view on project detail with inline GitHub viewer
  - Drag-and-drop reordering for repos within projects
  - Drag-and-drop reordering for projects in sidebar
affects: [06-06]

tech-stack:
  added: ["@dnd-kit/core", "@dnd-kit/sortable", "@dnd-kit/utilities", "react-resizable-panels"]
  patterns: ["DndContext + SortableContext wrapping for sortable lists", "react-resizable-panels Group/Panel/Separator for split views", "Optimistic reorder with API rollback"]

key-files:
  created:
    - src/components/projects/inline-github-viewer.tsx
    - src/components/projects/sortable-repo-card.tsx
  modified:
    - src/app/(dashboard)/projects/[id]/project-detail-client.tsx
    - src/components/layout/sidebar.tsx

key-decisions:
  - "Used react-resizable-panels v4 Group/Panel/Separator API (not PanelGroup/PanelResizeHandle)"
  - "PointerSensor with distance:8 activation constraint to allow clicks without triggering drag"
  - "Sidebar project reorder persists via Promise.all of individual PATCH calls"
  - "InlineGitHubViewer composes individual tab components directly rather than wrapping GitHubViewerPane"

patterns-established:
  - "DndContext + SortableContext pattern for drag-and-drop reordering with optimistic API updates"

duration: 6min
completed: 2026-03-17
---

# Phase 6 Plan 5: Split View and Drag-and-Drop Summary

**Resizable split view with inline GitHub viewer and dnd-kit drag-and-drop reordering for project repos and sidebar projects**

## Performance

- **Duration:** 6 min
- **Started:** 2026-03-17T03:19:45Z
- **Completed:** 2026-03-17T03:25:51Z
- **Tasks:** 2
- **Files modified:** 4

## Accomplishments
- Clicking a repo card opens resizable split view with GitHub viewer on right panel
- Drag-and-drop reordering for repos within project detail page
- Drag-and-drop reordering for projects in sidebar with hover drag handles
- InlineGitHubViewer renders all GitHub viewer tabs without overlay chrome

## Task Commits

Each task was committed atomically:

1. **Task 1: Install dependencies and create inline viewer + sortable wrappers** - `e575282` (feat)
2. **Task 2: Split view and drag-and-drop integration** - `1271d68` (feat)

## Files Created/Modified
- `src/components/projects/inline-github-viewer.tsx` - Inline GitHub viewer composing tab components without overlay
- `src/components/projects/sortable-repo-card.tsx` - Drag-sortable wrapper with GripVertical handle
- `src/app/(dashboard)/projects/[id]/project-detail-client.tsx` - Split view with PanelGroup and DndContext reordering
- `src/components/layout/sidebar.tsx` - Sortable project list with DndContext and drag handles

## Decisions Made
- Used react-resizable-panels v4 API: Group (not PanelGroup), Separator (not PanelResizeHandle), orientation (not direction), string sizes ("45%" not 45)
- PointerSensor with distance:8 activation constraint to allow clicks without triggering drag
- Sidebar project reorder uses Promise.all with individual PATCH calls to /api/projects/[id]
- InlineGitHubViewer composes tab components directly rather than wrapping the full GitHubViewerPane overlay

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Fixed react-resizable-panels API mismatch**
- **Found during:** Task 2 (Split view integration)
- **Issue:** Plan referenced PanelGroup/PanelResizeHandle/direction props but v4 uses Group/Separator/orientation
- **Fix:** Used aliased imports (Group as PanelGroup, Separator as PanelResizeHandle) and orientation prop with string sizes
- **Files modified:** src/app/(dashboard)/projects/[id]/project-detail-client.tsx
- **Verification:** TypeScript compilation passes
- **Committed in:** 1271d68 (Task 2 commit)

---

**Total deviations:** 1 auto-fixed (1 blocking)
**Impact on plan:** API name difference in newer library version. No scope creep.

## Issues Encountered
None beyond the API naming difference documented above.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Split view and drag-and-drop complete, ready for Plan 06 (final wiring and polish)
- All dnd-kit and resizable panels patterns established for potential reuse

---
*Phase: 06-repo-shopping-cart*
*Completed: 2026-03-17*
