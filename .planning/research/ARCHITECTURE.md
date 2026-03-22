# Architecture Research

**Domain:** In-app file viewer unified across viewer pane contexts
**Researched:** 2026-03-22
**Confidence:** HIGH — based on direct codebase inspection

---

## Current State Audit

Before recommending changes, it is essential to understand what already exists, because this codebase has two partially overlapping viewer systems.

### Two Viewer Systems Today

**System A: (viewer) route group** — Full-page viewer at `/(viewer)/[owner]/[repo]/...`

Lives in `src/app/(viewer)/`. Has its own layout with tab nav (Overview, Code, Issues, PRs, Actions). Uses:
- `src/components/viewer/file-tree.tsx` — virtualised flat tree, navigates via `<Link>` to in-app blob routes
- `src/components/viewer/file-tree-item.tsx` — each item is a `<Link href="/{owner}/{repo}/blob/{branch}/{path}">`
- `src/app/(viewer)/[owner]/[repo]/blob/[[...path]]/page.tsx` — SSR page: fetches file content, runs Shiki, renders `BlobContent`
- `src/components/viewer/blob-content.tsx` — full edit/diff/commit UI backed by Monaco + Shiki
- `src/components/viewer/file-header.tsx`, `breadcrumbs.tsx`, `code-view.tsx` — supporting atoms

This system already has in-app file viewing that works correctly. File clicks navigate to in-app routes, not GitHub.

**System B: GitHubViewerPane overlay** — Slide-in pane used on dashboard pages

Lives in `src/components/github-viewer/`. Used by dashboard, all-repos, collections, trending pages. Contains:
- `GitHubViewerPane.tsx` — 7-tab slide-in overlay (README, Code, Issues, PRs, Commits, Management, About)
- `FileTreeBrowser.tsx` — tree browser used inside the pane; **file clicks currently open GitHub** (`window.open`)
- `ReadmeViewer.tsx`, `IssuesTab.tsx`, `PullRequestsTab.tsx`, `CommitsTab.tsx`, `ManagementTab.tsx`

**System C: InlineGitHubViewer** — Split-panel viewer for Projects page

Lives in `src/components/projects/inline-github-viewer.tsx`. Uses the same tab set as `GitHubViewerPane` (6 tabs, no About). Uses `FileTreeBrowser` for the Code tab — same GitHub-open problem.

**System D: RepoViewerPane** — Legacy slide-in pane

Lives in `src/components/repos/repo-viewer-pane.tsx`. Only 2 tabs (Code, README). Uses a simpler `src/components/repos/file-tree.tsx` (not the github-viewer one). This appears to be the older version that `GitHubViewerPane` replaced. No dashboard page currently imports it — likely dead code.

### The Core Problem

`FileTreeBrowser.tsx`, `FileRow.handleClick` (line ~326):
```typescript
const handleClick = () => {
  if (isDir) {
    onToggleDir(item.path);
  } else {
    // Open file on GitHub
    window.open(
      `https://github.com/${owner}/${repoName}/blob/HEAD/${item.path}`,
      "_blank"
    );
  }
};
```

This is the only place that needs to change for file viewing in Systems B and C. Everything else — the API routes, the Shiki utility, the CodeView component — already exists.

### API Landscape

| Endpoint | Method | Shape | Current usage |
|----------|--------|-------|---------------|
| `/api/repos/[id]/contents?path=` | GET | `{ type: "directory", items }` or raw GitHub file obj | FileTreeBrowser directory listing |
| `/api/github/blob?owner=&repo=&path=&ref=` | GET | `{ type, name, path, size, sha, content (utf-8), downloadUrl, htmlUrl }` | Not yet used in pane context |
| `/api/github/content?owner=&repo=&path=&ref=` | GET | Raw GitHub API response (base64) | Tree page README loader |
| `/api/github/repos/contents` | PUT/DELETE | Commit result | BlobContent editor write operations |

The blob viewer page (`/blob/[[...path]]`) does its own SSR fetch via Octokit directly (not through an API route), and runs Shiki server-side. This SSR path is not reusable inside a client-side pane — it requires a page navigation.

---

## Standard Architecture

### System Overview

```
Dashboard Pages (6 contexts that use GitHubViewerPane or InlineGitHubViewer)
  ├── Dashboard       (dashboard-client.tsx)
  ├── All Repos       (all-repos-client.tsx)
  ├── Collections     (collection-detail-client.tsx)
  ├── Trending        (trending-client.tsx)
  ├── Projects detail (project-detail-client.tsx)  [uses InlineGitHubViewer, not pane]
  └── Search          (search-client.tsx)           [no viewer today]
         |
         v
  GitHubViewerPane  (slide-in overlay, 7 tabs)
  InlineGitHubViewer (split panel, 6 tabs)
         |
         | Code tab
         v
  FileTreeBrowser
         |
         | file click
         | [CURRENTLY: window.open to GitHub]
         | [TARGET: call onFileSelect callback]
         v
  FileContentPanel (NEW — rendered inline in Code tab)
         |
         v
  useFileContent hook (NEW)
         |
         v
  /api/github/blob?owner=&repo=&path=&ref=   (already exists)
         |
         v
  getHighlighter() singleton from src/lib/shiki.ts (already exists)
         |
         v
  CodeView component from src/components/viewer/code-view.tsx (already exists)


(viewer) Route Group -- separate full-page system, already complete, no change
  /{owner}/{repo}/tree/{branch}/{path}
         |
         | FileTreeItem <Link>
         v
  /{owner}/{repo}/blob/{branch}/{path}  (SSR Shiki, BlobContent editor)
```

### Component Responsibilities

| Component | Responsibility | Status |
|-----------|----------------|--------|
| `GitHubViewerPane` | Slide-in overlay; owns 7 tabs and selectedFile state | Exists, modify |
| `InlineGitHubViewer` | Split-panel viewer for Projects; owns 6 tabs and selectedFile state | Exists, modify |
| `FileTreeBrowser` | Directory tree browser; expands dirs inline; reports file selection | Exists, modify |
| `FileContentPanel` | Renders file content inside any pane; back nav | New |
| `useFileContent` | Fetches blob via `/api/github/blob`, decodes base64, runs client Shiki | New |
| `BlobContent` | Full edit/diff/commit UI (Monaco); owns viewer route blob page | Exists, no change |
| Blob page SSR | SSR Shiki; serves `/{owner}/{repo}/blob/...` route | Exists, no change |
| `CodeView` | Renders pre-highlighted HTML with line numbers | Exists, reuse in FileContentPanel |
| `getHighlighter()` | Shiki singleton from `src/lib/shiki.ts` | Exists, reuse |
| `/api/github/blob` | GET file content by owner/repo/path/ref | Exists, use |

---

## Recommended Project Structure

The change is additive. No restructuring of existing folders is needed.

```
src/
├── components/
│   ├── github-viewer/
│   │   ├── GitHubViewerPane.tsx       (modify — add selectedFile state, wire onFileSelect)
│   │   ├── FileTreeBrowser.tsx        (modify — add onFileSelect prop, remove window.open)
│   │   ├── FileContentPanel.tsx       (NEW — in-pane file content renderer)
│   │   ├── ReadmeViewer.tsx           (no change)
│   │   ├── IssuesTab.tsx              (no change)
│   │   ├── PullRequestsTab.tsx        (no change)
│   │   ├── CommitsTab.tsx             (no change)
│   │   └── ManagementTab.tsx          (no change)
│   └── projects/
│       └── inline-github-viewer.tsx   (modify — same selectedFile pattern)
└── hooks/
    └── use-file-content.ts            (NEW — fetches and prepares file for display)
```

### Structure Rationale

- **`FileContentPanel` in `github-viewer/`**: Keeps all pane-context viewer components co-located. This panel is distinct from `BlobContent` because it does not own branch-selector navigation or the full commit workflow header — those belong to the full-page context.
- **`use-file-content` hook**: Abstracts fetch + decode + highlight so both `GitHubViewerPane` and `InlineGitHubViewer` get identical behaviour without duplicating API call logic.
- **No change to `(viewer)` route group**: The full-page viewer is already correct. The problem is confined to the slide-in and split-panel overlay contexts.

---

## Architectural Patterns

### Pattern 1: Callback prop threading (onFileSelect)

**What:** `FileTreeBrowser` receives an `onFileSelect?: (path: string, sha: string) => void` prop. When defined, a file row click calls it instead of `window.open`. When undefined, fall back to the in-app blob route via `useRouter`.

**When to use:** Any time the tree browser is embedded inside a parent that controls the viewport. The parent decides what happens on file selection; the tree only reports it.

**Trade-offs:** Slightly more prop-passing, but maintains single-responsibility. The tree does not know about rendering; the content panel does not know about directory traversal.

**Example:**
```typescript
// FileTreeBrowser.tsx — modified FileRow.handleClick
const handleClick = () => {
  if (isDir) {
    onToggleDir(item.path);
  } else if (onFileSelect) {
    onFileSelect(item.path, item.sha ?? "");
  } else {
    // Fallback: navigate to (viewer) route group
    router.push(`/${owner}/${repoName}/blob/HEAD/${item.path}`);
  }
};
```

Note: `FileItem` type in `FileTreeBrowser` does not currently include `sha`. The API response from `/api/repos/[id]/contents` does not return `sha` in the directory listing shape either. The simplest fix is to pass only `path` from `onFileSelect` and look up `sha` inside `FileContentPanel` when the blob is fetched (the blob API response includes it). The `sha` is needed for edit operations, not for read-only viewing.

### Pattern 2: Panel-level file content state (not global store)

**What:** `GitHubViewerPane` and `InlineGitHubViewer` each hold `selectedFile: { path: string } | null` in local `useState`. When non-null, the Code tab renders `FileContentPanel` instead of `FileTreeBrowser`. The back button sets `selectedFile` to null.

**When to use:** File selection is ephemeral — it exists only while a pane is open. There is no reason to persist it across sessions or share it globally.

**Trade-offs:** Each pane independently tracks its own selection. This is correct; they are independent overlay instances. Lifting this to Zustand would cause stale file selections to persist when the pane is closed and reopened for a different repo.

**Example:**
```typescript
// Inside GitHubViewerPane.tsx
const [selectedFile, setSelectedFile] = useState<{ path: string } | null>(null);

// Reset when the repo changes
useEffect(() => {
  setSelectedFile(null);
}, [repo.id]);

// Code tab render:
activeTab === "code" ? (
  selectedFile ? (
    <FileContentPanel
      owner={repo.owner}
      name={repo.name}
      branch={githubInfo?.defaultBranch ?? "main"}
      filePath={selectedFile.path}
      onBack={() => setSelectedFile(null)}
    />
  ) : (
    <FileTreeBrowser
      repoId={repo.id}
      owner={repo.owner}
      name={repo.name}
      onFileSelect={(path) => setSelectedFile({ path })}
    />
  )
) : null
```

### Pattern 3: Client-side Shiki highlight in FileContentPanel

**What:** `FileContentPanel` fetches file content via `useFileContent` hook, then runs Shiki client-side using the singleton `getHighlighter()` from `src/lib/shiki.ts`. The blob page does this server-side; inside a `"use client"` pane component there is no SSR boundary, so client-side highlight is the correct approach.

**When to use:** Any time syntax highlighting is needed inside a client component without triggering a page navigation.

**Trade-offs:** First highlight in a session incurs a ~200–400ms WASM initialization. Subsequent highlights use the cached singleton and are fast. The pane already has loading states, so this latency is not user-visible as a regression.

An alternative is a server-side route (`/api/github/blob/highlighted`) that runs Shiki and returns pre-rendered HTML — this mirrors exactly what `blob/[[...path]]/page.tsx` does, and the logic could be extracted to a shared utility. This would eliminate client-side WASM load entirely. Either approach works; client-side Shiki is simpler for the first pass.

**Example (`useFileContent` sketch):**
```typescript
// src/hooks/use-file-content.ts
export function useFileContent(owner: string, repo: string, path: string, ref: string) {
  const [state, setState] = useState<{
    content: string | null;
    highlightedHtml: string | null;
    language: string;
    size: number;
    loading: boolean;
    error: string | null;
  }>({ content: null, highlightedHtml: null, language: "plaintext", size: 0, loading: true, error: null });

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setState(s => ({ ...s, loading: true, error: null }));
      try {
        const res = await fetch(
          `/api/github/blob?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}&path=${encodeURIComponent(path)}&ref=${encodeURIComponent(ref)}`
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!data.content) {
          setState(s => ({ ...s, loading: false, content: null, error: "Binary file" }));
          return;
        }
        const language = getLanguageFromPath(path);
        const highlighter = await getHighlighter();
        const html = highlighter.codeToHtml(data.content, { lang: language, theme: "github-dark" });
        if (!cancelled) {
          setState({ content: data.content, highlightedHtml: html, language, size: data.size, loading: false, error: null });
        }
      } catch (err: any) {
        if (!cancelled) setState(s => ({ ...s, loading: false, error: err.message }));
      }
    }
    load();
    return () => { cancelled = true; };
  }, [owner, repo, path, ref]);

  return state;
}
```

---

## Data Flow

### File Click in GitHubViewerPane (target state)

```
User clicks file row in FileTreeBrowser
    |
    v
FileTreeBrowser.FileRow.handleClick
    → calls onFileSelect(item.path)
    |
    v
GitHubViewerPane
    → setSelectedFile({ path: item.path })
    → re-render: Code tab now shows FileContentPanel
    |
    v
FileContentPanel mounts, calls useFileContent(owner, name, branch, path)
    |
    v
useFileContent: GET /api/github/blob?owner=&repo=&path=&ref=
    |
    v
/api/github/blob route.ts (withGitHubSession wrapper)
    → octokit.rest.repos.getContent({ owner, repo, path, ref })
    → returns { type: "file", content (utf-8 decoded), sha, size, downloadUrl, htmlUrl }
    |
    v
useFileContent: getLanguageFromPath(path) + getHighlighter().codeToHtml(...)
    |
    v
FileContentPanel renders:
    ← Back button (sets selectedFile to null, returns to tree)
    ← File path breadcrumb
    ← CodeView component (pre-highlighted HTML)
    ← Optional: Edit button (opens Monaco, phase 2)
```

### File Click in (viewer) Route Group (already correct, no change)

```
User clicks FileTreeItem
    |
    v
<Link href="/{owner}/{repo}/blob/{branch}/{path}">
    |
    v
blob/[[...path]]/page.tsx (Server Component, SSR)
    → Direct Octokit call
    → Shiki server-side
    → BlobContent component (Monaco editor, diff, commit)
```

### Key State Boundaries

```
GitHubViewerPane owns:
  activeTab: Tab                     (local useState)
  selectedFile: { path } | null      (local useState, NEW)
  githubInfo: GitHubInfo | null      (local useState)
  rateLimitRemaining: number         (local useState)

FileTreeBrowser owns:
  currentPath: string                (local useState)
  expandedDirs: Record               (local useState)
  [no file content responsibility]

FileContentPanel + useFileContent own:
  content: string | null             (from hook)
  highlightedHtml: string | null     (from hook)
  loading: boolean                   (from hook)
  error: string | null               (from hook)
  editing: boolean                   (local useState, phase 2 only)

viewer-store.ts (Zustand, persisted):
  sidebarWidth, activeTab, showBlame (existing, do not add selectedFile here)
```

---

## Integration Points by Page Context

### Pages that use GitHubViewerPane (no change to these files)

| Page | File | Change needed |
|------|------|---------------|
| Dashboard | `dashboard-client.tsx` | None — change propagates through GitHubViewerPane |
| All Repos | `all-repos-client.tsx` | None |
| Collection Detail | `collection-detail-client.tsx` | None |
| Trending | `trending-client.tsx` | None |

### Pages that use InlineGitHubViewer

| Page | File | Change needed |
|------|------|---------------|
| Projects Detail | `project-detail-client.tsx` | None — change propagates through InlineGitHubViewer |

### Components that need modification

| Component | File | Change |
|-----------|------|--------|
| `FileTreeBrowser` | `github-viewer/FileTreeBrowser.tsx` | Add `onFileSelect` prop; replace `window.open`; add router fallback |
| `GitHubViewerPane` | `github-viewer/GitHubViewerPane.tsx` | Add `selectedFile` state; thread `onFileSelect`; conditional render |
| `InlineGitHubViewer` | `projects/inline-github-viewer.tsx` | Same `selectedFile` pattern as GitHubViewerPane |

### Components that are new

| Component | File | Depends on |
|-----------|------|------------|
| `FileContentPanel` | `github-viewer/FileContentPanel.tsx` | `useFileContent`, `CodeView` |
| `useFileContent` | `hooks/use-file-content.ts` | `/api/github/blob`, `shiki.ts` |

### Components that do not change

| Component | Reason |
|-----------|--------|
| `(viewer)` route group (all files) | Already correct — in-app routing via `<Link>` |
| `BlobContent` | Belongs to full-page context; not reused inside pane |
| `CodeView` | Reused by `FileContentPanel` without modification |
| All github-viewer tab components except FileTreeBrowser | No file-viewer responsibility |

---

## New vs Modified Explicit Summary

| Item | Action | Description |
|------|--------|-------------|
| `use-file-content.ts` (new hook) | Create | Fetch blob from `/api/github/blob`, client-side Shiki highlight |
| `FileContentPanel.tsx` (new component) | Create | Back button + path header + CodeView; lives in `github-viewer/` |
| `FileTreeBrowser.tsx` | Modify | `onFileSelect` prop added; `window.open` replaced; router fallback for standalone use |
| `GitHubViewerPane.tsx` | Modify | `selectedFile` state; `onFileSelect` threaded to `FileTreeBrowser`; conditional Code tab render |
| `InlineGitHubViewer.tsx` | Modify | Same `selectedFile` + `onFileSelect` pattern |
| `RepoViewerPane.tsx` | Deprecate/remove | Legacy 2-tab pane; no active callers found; safe to remove |
| All other files | No change | |

---

## Build Order (dependency-aware)

**Step 1 — `use-file-content.ts`**
No dependencies on new code. Can be developed and unit-tested in isolation. Returns `{ content, highlightedHtml, language, size, loading, error }`.

**Step 2 — `FileContentPanel.tsx`**
Depends only on `useFileContent` (Step 1) and existing `CodeView`. Can be stubbed with hardcoded props during development.

**Step 3 — Modify `FileTreeBrowser.tsx`**
Add `onFileSelect` prop. This is backward-compatible — existing callers that do not pass `onFileSelect` fall through to the router fallback. No callers break.

**Step 4 — Modify `GitHubViewerPane.tsx`**
Depends on `FileContentPanel` (Step 2) and modified `FileTreeBrowser` (Step 3). Add `selectedFile` state, wire `onFileSelect`, conditional render.

**Step 5 — Modify `InlineGitHubViewer.tsx`**
Identical pattern to Step 4. Can be done in parallel with Step 4.

**Step 6 — Remove `RepoViewerPane.tsx` (optional cleanup)**
Only if confirmed dead code. Verify no active imports before deleting.

---

## Anti-Patterns

### Anti-Pattern 1: Adding a duplicate file content API route

**What people do:** Create `/api/github/file-content` because `/api/github/blob` is not obvious.

**Why it's wrong:** `/api/github/blob` already exists and returns exactly the shape needed: `{ type, name, path, size, sha, content (utf-8 decoded), downloadUrl, htmlUrl }`. Adding a duplicate wastes maintenance surface and creates divergence risk.

**Do this instead:** Call `/api/github/blob?owner=&repo=&path=&ref=` from `useFileContent`.

### Anti-Pattern 2: Navigating to the blob page route from inside a pane

**What people do:** On file click, call `router.push(`/${owner}/${repo}/blob/...`)` or `window.open(...)`.

**Why it's wrong:** This exits the pane context. The user loses their tab state, the pane close animation never runs, and the UX is jarring. The pane exists so users can browse repo content without leaving the dashboard.

**Do this instead:** Render `FileContentPanel` inline in the Code tab. The back button restores the tree view.

### Anti-Pattern 3: Storing `selectedFile` in Zustand

**What people do:** Add `selectedFile` to `viewer-store.ts` to make it accessible globally.

**Why it's wrong:** `selectedFile` is ephemeral pane state. The viewer store persists to `localStorage`. Persisting `selectedFile` would cause the pane to open showing a file from a previous session's repo. The pane mounts/unmounts with `selectedRepo`, making local state already correctly scoped.

**Do this instead:** Keep `selectedFile` in `useState` inside `GitHubViewerPane` and `InlineGitHubViewer`. Reset it in a `useEffect` that watches `repo.id`.

### Anti-Pattern 4: Duplicating Shiki initialization inside `FileContentPanel`

**What people do:** Call `createHighlighter(...)` directly inside `FileContentPanel`.

**Why it's wrong:** `src/lib/shiki.ts` already exports a `getHighlighter()` singleton that memoizes the WASM instance. Calling `createHighlighter` again creates a second instance, doubles memory, and doubles cold-start latency.

**Do this instead:** Import `getHighlighter` and `getLanguageFromPath` from `@/lib/shiki`.

### Anti-Pattern 5: Embedding Monaco inside the pane without careful lazy-loading

**What people do:** Import `CodeEditor` (Monaco) at the top of `FileContentPanel` so editing is immediately available.

**Why it's wrong:** Monaco is ~2 MB. If it is imported eagerly, it is bundled into the pane chunk even when the user only wants to read files. This slows initial load for all dashboard pages that mount the pane.

**Do this instead:** Make the edit button trigger a dynamic import (`next/dynamic`) of the editor component only when the user clicks Edit. Read-only viewing via `CodeView` requires no Monaco bundle.

---

## Scaling Considerations

| Concern | Current approach | If it becomes a problem |
|---------|-----------------|------------------------|
| Shiki WASM cold start (~300ms) | Client-side singleton; user sees loading state in pane | Add `/api/github/blob/highlighted` server route; return pre-rendered HTML (mirrors blob page SSR) |
| GitHub API rate limits | `/api/github/blob` uses per-user OAuth token; 5000 req/hr | Add `Cache-Control: max-age=300` to blob route response for read-only content |
| Large files (>1 MB) | GitHub API returns no `content` for files >1 MB | Handle in `FileContentPanel`: show file size + download link, same as blob page |
| Binary files | `content` field is null for binary | Handle in `FileContentPanel`: show download link, same as blob page |

---

## Sources

- Direct inspection: `src/components/github-viewer/FileTreeBrowser.tsx` — `window.open` call confirmed at FileRow.handleClick
- Direct inspection: `src/components/github-viewer/GitHubViewerPane.tsx` — 7-tab structure, Code tab renders `FileTreeBrowser`
- Direct inspection: `src/components/projects/inline-github-viewer.tsx` — 6-tab structure, Code tab renders `FileTreeBrowser`
- Direct inspection: `src/app/(viewer)/[owner]/[repo]/blob/[[...path]]/page.tsx` — SSR Shiki flow
- Direct inspection: `src/components/viewer/file-tree-item.tsx` — correct in-app `<Link>` usage
- Direct inspection: `src/app/api/github/blob/route.ts` — existing blob content API, confirmed response shape
- Direct inspection: `src/app/api/repos/[id]/contents/route.ts` — directory listing API shape
- Direct inspection: `src/lib/shiki.ts` — singleton highlighter pattern confirmed
- Direct inspection: `src/stores/viewer-store.ts` — persisted state scope confirmed
- Direct inspection: `src/components/viewer/code-view.tsx` — reusable read-only highlight renderer
- Direct inspection: `src/components/viewer/blob-content.tsx` — Monaco edit workflow, reference for FileContentPanel scope

---

*Architecture research for: RepoVault unified viewer and in-app file content display*
*Researched: 2026-03-22*
