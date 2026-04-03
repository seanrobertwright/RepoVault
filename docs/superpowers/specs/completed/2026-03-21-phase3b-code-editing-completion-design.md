# Phase 3b: Code Editing Completion — Design Spec

**Date:** 2026-03-21
**Goal:** Complete the code editing experience with file creation, deletion, diff view, Ctrl+S shortcut, and unsaved changes warning.

**Prerequisite:** Phase 3a (Monaco editor, commit dialog, branch selector) is merged.

---

## Decisions

- **File creation:** Modal dialog with path input, then Monaco editor for new content. Commits via existing PUT contents API (no `sha` = new file).
- **File deletion:** Confirmation dialog with commit message. Uses DELETE method on existing contents route.
- **Diff view:** Monaco's built-in DiffEditor component, toggled via button in the edit toolbar. Shows original vs modified side-by-side.
- **Ctrl+S:** Keyboard shortcut opens commit dialog when editor is dirty.
- **Unsaved changes:** `beforeunload` event warning when editor has unsaved changes.

---

## API Changes

Add `DELETE` export to existing `src/app/api/github/repos/contents/route.ts`:

| Method | Route | Purpose |
|--------|-------|---------|
| DELETE | `/api/github/repos/contents` | Delete file. Body: `owner`, `repo`, `path`, `sha`, `message`, `branch`. |

No new route files needed — Next.js App Router supports multiple methods per `route.ts`.

---

## New Components

### `create-file-dialog.tsx` (`src/components/editor/create-file-dialog.tsx`)
- Modal overlay with backdrop
- Inputs: file path (e.g., `src/lib/new-file.ts`), commit message (defaults to "Create {filename}")
- Branch choice: commit to current branch or create new (reuses same pattern as commit dialog)
- On submit: base64-encode empty/initial content, call PUT contents API without `sha`
- On success: navigate to the new file's blob page
- Validates path is non-empty, shows error on failure

### `delete-file-dialog.tsx` (`src/components/editor/delete-file-dialog.tsx`)
- Confirmation modal
- Shows file path being deleted
- Commit message input (defaults to "Delete {filename}")
- Branch choice: current or new branch
- On confirm: call DELETE contents API with file's SHA
- On success: navigate to parent directory tree view

---

## Enhancements to Existing Components

### `code-editor.tsx`
- Add new `CodeDiffEditor` named export
- Uses Monaco's `DiffEditor` component (also lazy-loaded via `next/dynamic`)
- Props: `original` (string), `modified` (string), `fileName` (for language detection)
- Same cyberpunk theme registration
- Read-only (diff view is for review, not editing)

### `blob-content.tsx`
- Add `showDiff` state toggle
- In edit mode toolbar: add "Diff" toggle button between the dirty indicator and Cancel
- When `showDiff` is true and `dirty` is true: render `CodeDiffEditor` instead of `CodeEditor`
- Add `useEffect` for `Ctrl+S` / `Cmd+S` that opens commit dialog when dirty
- Add `useEffect` for `beforeunload` that warns when dirty and editing

### `FileTreeBrowser.tsx`
- Add "New file" button in the header area (next to branch selector)
- Add delete icon (Trash2) on file rows (not directory rows), visible on hover
- Both buttons open their respective dialog modals
- Dialogs need owner/repo/branch context — pass through from component props

### `use-file-editor.ts`
- Add `useDeleteFile()` mutation hook calling DELETE `/api/github/repos/contents`

---

## File Structure

### New Files
| File | Responsibility |
|------|---------------|
| `src/components/editor/create-file-dialog.tsx` | New file creation modal |
| `src/components/editor/delete-file-dialog.tsx` | File deletion confirmation |

### Modified Files
| File | Changes |
|------|---------|
| `src/app/api/github/repos/contents/route.ts` | Add DELETE export |
| `src/components/editor/code-editor.tsx` | Add CodeDiffEditor export |
| `src/components/viewer/blob-content.tsx` | Add diff toggle, Ctrl+S, beforeunload |
| `src/components/github-viewer/FileTreeBrowser.tsx` | Add "New file" button, delete button on files |
| `src/hooks/use-file-editor.ts` | Add useDeleteFile hook |
