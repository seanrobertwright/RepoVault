# Phase 3a: Code Editing — Design Spec

**Date:** 2026-03-21
**Goal:** Monaco editor for in-browser file editing with commit creation and branch management. Edit existing files, commit to current or new branch, optionally open a PR.

**Scope:** Phase 3a covers edit + commit + branch browsing. Phase 3b (follow-up) will add file creation, deletion, diff view, Ctrl+S shortcut, and unsaved changes warning.

---

## Decisions

- **Edit mode:** Dual-mode blob page — Shiki read-only view by default, Monaco editor on "Edit" click. Monaco is lazy-loaded to keep the common read path fast.
- **Permissions:** Edit button shows on all repos. If the user lacks write access, the commit fails with a clear error message. No permission pre-check.
- **Branch management:** Branch selector for browsing any branch. Commit dialog offers committing to current branch or creating a new one. Optional "Open a PR" checkbox when committing to a new branch.

---

## API Routes

All routes use the existing `withGitHubSession` + Octokit pattern.

| Method | Route | Purpose |
|--------|-------|---------|
| PUT | `/api/github/repos/contents` | Create or update file. Body: `owner`, `repo`, `path`, `content` (base64), `message`, `sha` (for updates), `branch`. |
| POST | `/api/github/repos/branches` | Create branch. Body: `owner`, `repo`, `branch` (new name), `sha` (source commit). |

The existing `/api/github/branches` GET route (from Phase 1) provides branch listing.

---

## Components

### `code-editor.tsx` (`src/components/editor/code-editor.tsx`)
- Monaco editor wrapper, lazy-loaded via `next/dynamic` with `ssr: false`
- Props: `value`, `language`, `onChange`, `readOnly`
- Auto-detects language from file extension
- Cyberpunk dark theme: background #0a0a14, neon syntax colors matching existing Shiki theme
- Registers custom Monaco theme on mount
- Min height 400px, fills available width

### `commit-dialog.tsx` (`src/components/editor/commit-dialog.tsx`)
- Modal overlay with backdrop
- Inputs:
  - Commit message (required, defaults to "Update {filename}")
  - Extended description (optional textarea)
  - Branch choice: radio between "Commit directly to `{current}`" or "Create new branch"
  - New branch name input (shown when "create new" selected)
  - "Open a pull request" checkbox (shown when "create new" selected)
- On submit:
  1. If creating new branch: call POST `/api/github/repos/branches`
  2. Call PUT `/api/github/repos/contents` with content + commit message + branch
  3. If "Open PR" checked: navigate to `/{owner}/{repo}/pulls/new` with head/base pre-filled (via query params)
  4. Otherwise: navigate back to blob view on the committed branch
- Shows loading spinner during commit, error message on failure

### `branch-selector.tsx` (`src/components/editor/branch-selector.tsx`)
- Dropdown for switching branches in the blob/tree views
- Reuses the existing `useBranches` hook from `src/hooks/use-pr.ts`
- Shows branch list with search/filter, default badge, protected badge
- On select: navigates to the same file path on the selected branch
- Props: `owner`, `repo`, `currentBranch`, `filePath` (for building navigation URL)

### `blob-content.tsx` (`src/components/viewer/blob-content.tsx`)
- Client component wrapping the read/edit toggle
- Props: `owner`, `repo`, `branch`, `filePath`, `fileName`, `content` (raw text), `sha`, `highlightedHtml` (Shiki output)
- State: `editing` boolean, `editorValue` string, `dirty` boolean
- Default: renders Shiki HTML with an "Edit" pencil button
- Edit mode: renders `CodeEditor` + "Cancel"/"Commit changes..." buttons + "Modified" dirty indicator
- "Cancel" discards changes and returns to read mode
- "Commit changes..." opens `CommitDialog`

---

## Blob Page Changes

The server component `src/app/(viewer)/[owner]/[repo]/blob/[[...path]]/page.tsx` currently fetches file content and renders Shiki HTML.

Changes:
- Continue fetching content and generating Shiki HTML server-side
- Pass `owner`, `repo`, `branch`, `filePath`, `fileName`, `content` (decoded text), `sha`, and `highlightedHtml` to the new `BlobContent` client component
- Remove the inline rendering of Shiki HTML and file header from the server component — `BlobContent` handles display

---

## FileTreeBrowser Changes

Add a branch selector at the top of `src/components/github-viewer/FileTreeBrowser.tsx`:
- Import and render `BranchSelector` above the file list
- Pass current branch (default branch from repo data) and wire `onSelect` to reload file tree for the new branch
- The FileTreeBrowser already fetches via `/api/github/tree` — add a `ref` query param for branch

---

## React Query Hooks

New file `src/hooks/use-file-editor.ts`:

```typescript
useCommitFile() — mutation
  POST body: { owner, repo, path, content, message, sha, branch }
  On success: invalidate file content queries

useCreateBranch() — mutation
  POST body: { owner, repo, branch, sha }
  On success: invalidate branches query
```

---

## File Structure

### New Files
| File | Responsibility |
|------|---------------|
| `src/app/api/github/repos/contents/route.ts` | Create/update file API |
| `src/app/api/github/repos/branches/route.ts` | Create branch API |
| `src/hooks/use-file-editor.ts` | Commit and branch creation hooks |
| `src/components/editor/code-editor.tsx` | Monaco wrapper with cyberpunk theme |
| `src/components/editor/commit-dialog.tsx` | Commit modal |
| `src/components/editor/branch-selector.tsx` | Branch switching dropdown |
| `src/components/viewer/blob-content.tsx` | Client wrapper toggling read/edit mode |

### Modified Files
| File | Changes |
|------|---------|
| `src/app/(viewer)/[owner]/[repo]/blob/[[...path]]/page.tsx` | Pass data to BlobContent client wrapper |
| `src/components/github-viewer/FileTreeBrowser.tsx` | Add branch selector at top |

### New Dependency
- `@monaco-editor/react` — Monaco editor React wrapper
