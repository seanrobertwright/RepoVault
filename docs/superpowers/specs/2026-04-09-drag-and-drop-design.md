# Drag and Drop: Repo Cards to Sidebar Targets

## Overview

Add drag-and-drop so users can drag repo cards from any page (Dashboard, All Repos, Trending, AI Scout) onto sidebar targets (Collections, Projects, Security) to add repos without navigating away.

## Architecture

### Approach: Nested DnD Contexts

A single `DragDropProvider` wraps the entire app layout (sidebar + page content). Existing sidebar DnD contexts for reordering collections/projects remain nested inside. dnd-kit's built-in nesting support ensures the correct context handles each interaction.

- **Top-level context**: handles cross-component repo card -> sidebar drops
- **Inner contexts**: handle sidebar reorder (unchanged)
- **Collision detection**: `pointerWithin` at top level (activates only the target the pointer is inside, works well with nesting)
- **Context disambiguation**: all drag items carry a `data.type` discriminator (`"repo-card"` vs `"sidebar-reorder"`). The top-level `onDragEnd` ignores events where `active.data.current.type !== "repo-card"`. The inner sidebar `onDragEnd` handlers ignore events where the type is `"repo-card"`. This prevents a repo-card drop from triggering a sidebar reorder and vice versa.

### Provider Placement

`DragDropProvider` is placed inside `app-shell.tsx`, wrapping both `<Sidebar />` and `<SidebarInset>` but inside `<SidebarProvider>`. This ensures the DnD context covers both drag sources (page content) and drop targets (sidebar) while preserving shadcn's sidebar context.

### Drag Data Shape

```typescript
interface RepoDragData {
  type: "repo-card";
  repoId: string;          // DB id or "github:owner/name" for external
  fullName: string;        // "owner/name"
  name: string;
  owner: string;
  source: "dashboard" | "repos" | "trending" | "scout";
  isExternal: boolean;     // true for trending/scout repos not yet in DB
}
```

## New Components

| Component | Location | Purpose |
|-----------|----------|---------|
| `DragDropProvider` | `src/components/dnd/drag-drop-provider.tsx` | Layout-level context. Handles `onDragStart`, `onDragOver`, `onDragEnd`. Renders the `DragOverlay`. Exposes `isDraggingRepo` via context. |
| `DraggableRepoCard` | `src/components/dnd/draggable-repo-card.tsx` | Wraps existing `RepoCard` with `useDraggable`. Attaches `RepoDragData`. Adds hover hint styles (cursor change + subtle glow). |
| `DroppableSidebarItem` | `src/components/dnd/droppable-sidebar-item.tsx` | Wraps sidebar menu items with `useDroppable`. Shows highlight states on drag-over. |
| `DropPickerDialog` | `src/components/dnd/drop-picker-dialog.tsx` | Modal for when user drops on parent label. Full list with search + "Create new" option. |
| `RepoCardDragOverlay` | `src/components/dnd/repo-card-drag-overlay.tsx` | Mini card (~60% size) showing name, owner, star count. Follows cursor during drag. |

## Modified Components

| Component | Change |
|-----------|--------|
| `sidebar.tsx` | Wrap Collections/Projects/Security items with `DroppableSidebarItem`. Add auto-expand-on-hover logic. |
| Root layout | Wrap content area with `DragDropProvider`. |
| Dashboard, All Repos, Trending pages | Replace `RepoCard` with `DraggableRepoCard`. |
| Scout chat | Wrap inline repo suggestion cards with `DraggableRepoCard`. Scout cards render inside chat messages -- the draggable wrapper must not disrupt chat layout (use `display: contents` or inline-block styling). |
| `security-reports-client.tsx` | Read `newReport` query param to auto-open New Report dialog with repo pre-filled. |

`repo-card.tsx` is NOT modified -- `DraggableRepoCard` wraps it externally.

## Drag Interaction

### Initiation

- Whole card is draggable with 5px activation distance (PointerSensor)
- On hover: cursor changes to `grab`, subtle border glow indicates draggability
- While dragging: original card reduces opacity, mini card overlay follows cursor

### Click vs Drag Suppression

`DraggableRepoCard` tracks whether a drag occurred via dnd-kit's `isDragging` state. It wraps the inner `RepoCard`'s `onClick`/`onViewerOpen` handler with a guard that suppresses the click if a drag just completed. This prevents the repo viewer from opening after every drag attempt.

### Drag Overlay

Mini card at ~60% size showing repo name, owner, and star count. Slight rotation (2deg) for visual lift. Semi-transparent background with blur.

## Sidebar Drop Targets

### Droppable IDs

- `drop-collection-{id}` -- specific collection sub-item
- `drop-collection-parent` -- "Collections" parent label
- `drop-project-{id}` -- specific project sub-item
- `drop-project-parent` -- "Projects" parent label
- `drop-security` -- "Security" label

### Collapsed Sidebar Behavior

When the sidebar is collapsed (`state === "collapsed"`), sub-items are not rendered. During a drag:

- Parent labels (Collections, Projects, Security) remain visible as icon-only drop targets
- Dropping on a collapsed parent label opens the `DropPickerDialog` (same as the parent fallback)
- The sidebar does NOT auto-expand to full width during drag (too disruptive)

### Auto-Expand on Hover (Expanded Sidebar Only)

- Hovering over "Collections" or "Projects" parent while dragging starts a 500ms timer
- After 500ms: section expands (reveals sub-items as drop targets)
- Moving cursor away cancels the timer but does NOT collapse (user can re-approach)
- When drag ends: any auto-expanded sections collapse back to pre-drag state

### Drop Target Highlighting

| State | Visual |
|-------|--------|
| Drag active, not hovering | Sidebar items show subtle dashed border |
| Hovering over parent label | Background glow with primary color, border solidifies |
| Hovering over specific sub-item | Primary color left border + background tint |

### DropPickerDialog (Parent Label Fallback)

When user drops on "Collections" or "Projects" parent label (not a specific sub-item):

- Modal opens with full list of collections/projects (not limited to sidebar's top 10)
- Search/filter input at top
- "Create new" button at bottom (uses existing create collection/project flow)
- After creating, the new item is automatically selected and the repo is added to it
- Selecting an existing item completes the drop
- Closing the dialog cancels the drop (no action taken)

Receives pending repo drag data via `DragDropProvider` context.

## Drop Handling by Target

### Collections

1. If `isExternal`: call `POST /api/repos/import-single` (star + import), use the **returned `id`** as `repoId` for step 2
2. Call `POST /api/repos/{repoId}/collections` with `{ collectionId }`
3. Dispatch `collections-changed` event
4. Toast: "Added {repo} to {collection}" with undo link

### Projects

1. If `isExternal`: call `POST /api/repos/import-single` (star + import), use the **returned `id`** as `repoId` for step 2
2. Call `POST /api/projects/{projectId}/repos` with `{ repoId, status: "evaluating" }`
3. Dispatch `projects-changed` event
4. Toast: "Added {repo} to {project}" with undo link

### Security

1. If `isExternal`: call `POST /api/repos/import-single` (star + import)
2. Navigate to `/security?newReport={encodeURIComponent(fullName)}`
3. `security-reports-client.tsx` reads `newReport` search param on mount via `useSearchParams()`
4. If present: auto-opens `NewReportDialog` with repo name pre-filled in the repo selector
5. Clears the query param via `router.replace("/security")` after dialog opens (prevents re-trigger on refresh)
6. User picks preset and tests, clicks Run
7. No undo for Security (no mutation at drop time -- user still has to confirm)

## New API Endpoint

### `POST /api/repos/import-single`

```typescript
// Request
{
  fullName: string;   // "owner/name"
  star: boolean;      // true for trending/scout drops
}

// Response (201)
{
  id: string;         // DB repo ID
  fullName: string;
  name: string;
  owner: string;
}
```

**Logic:**

1. Check if repo already exists in DB for this user (by `fullName`) -- return existing if so
2. Fetch repo metadata from GitHub REST API (`GET /repos/{owner}/{name}`)
3. If `star: true`: star on GitHub (`PUT /user/starred/{owner}/{name}`)
4. Create `Repo` record in DB with `source: "star"`
5. Return new record

## Source Page Behavior

| Page | Repo Source | On Drop |
|------|------------|---------|
| Dashboard | DB repos | Add directly to target |
| All Repos | DB repos | Add directly to target |
| Trending | External (GitHub API) | Star + import + add (atomic, ~1-2s with loading indicator) |
| AI Scout | External (chat results) | Star + import + add (same as Trending) |

## Error Handling

- **Star/import fails**: toast error "Failed to save {repo}", no partial state
- **Add-to-target fails after import**: toast error, but repo is in DB (acceptable -- already starred)
- **Repo already in target**: toast info "Already in {target}", no error
- **Drop canceled** (escape or drop outside target): no action, drag overlay disappears

## Event Broadcasting

After successful drop:
- `window.dispatchEvent(new Event("collections-changed"))` or `"projects-changed"`
- Sidebar refetches and updates counts

## Toast Notifications

- Success: "Added {repoName} to {targetName}" with clickable undo
- Undo calls the appropriate DELETE endpoint to reverse the action
- Error: "Failed to add {repoName}" with retry option
- Info: "{repoName} already in {targetName}"

## Out of Scope (Future)

- **Keyboard drag**: dnd-kit supports `KeyboardSensor` for accessible drag-and-drop. Not included in this iteration -- repos can still be added to collections/projects via existing buttons. Can be added later.
- **Multi-select drag**: dragging multiple repo cards at once. Not needed for MVP.
