# Feature Research

**Domain:** In-app file viewer and unified repo viewing — consistent code browsing across all dashboard pages
**Researched:** 2026-03-22
**Confidence:** HIGH (codebase audit — all viewer components read directly) / MEDIUM (ecosystem patterns via WebSearch + GitHub engineering blog)

---

## Context: The Existing Viewer Ecosystem

RepoVault has two distinct viewer systems that evolved independently and are now inconsistent:

### System A: Slide-in pane (GitHubViewerPane + FileTreeBrowser)
Used by: Dashboard, All Repos, Collections, Trending
- `GitHubViewerPane` — full-featured 7-tab side panel (README, Code, Issues, PRs, Commits, Management, About)
- `FileTreeBrowser` — tree with inline directory expansion, but **file clicks open GitHub in new tab** (line 330: `window.open(https://github.com/...)`)
- `InlineGitHubViewer` — same 6-tab logic embedded in Projects page (no slide-in, no About tab)
- Both use the same tab set and child components (`ReadmeViewer`, `IssuesTab`, etc.) — good

### System B: Full-page viewer (viewer route group)
Used by: Direct navigation to `/{owner}/{repo}/*`
- Separate route group at `src/app/(viewer)/[owner]/[repo]/`
- Full-page layout with GitHub-style navigation tabs (Overview, Code, Issues, PRs, Actions)
- `BlobPage` — server-side Shiki syntax highlighting, line numbers, line-click highlighting, download, edit mode with Monaco, delete, diff, commit dialog
- `FileHeader` — file metadata bar (size, line count, language badge, history link, download, open-on-GitHub)
- `CodeView` — table-based line rendering with `#L{n}` URL hash support, click-to-highlight
- `BlobContent` — wraps CodeView + Monaco editor + commit/delete dialogs

### The Inconsistency Map

| Page | Repo Card Click | File Click in Tree |
|------|----------------|-------------------|
| Dashboard | `GitHubViewerPane` slide-in | Opens GitHub.com |
| All Repos | `GitHubViewerPane` slide-in | Opens GitHub.com |
| Collections | `GitHubViewerPane` slide-in | Opens GitHub.com |
| Trending | `GitHubViewerPane` slide-in | Opens GitHub.com |
| Projects | `InlineGitHubViewer` embedded | Opens GitHub.com |
| Scout | No viewer (chat only) | N/A |
| `/owner/repo` routes | Full-page viewer | In-app `BlobPage` |

**Root cause:** `FileTreeBrowser.tsx` line 330 unconditionally calls `window.open()` for all file clicks. The full-page `BlobPage` exists and works but is only reachable via direct URL, not from the dashboard file tree.

---

## Feature Landscape

### Table Stakes (Users Expect These)

Features that any code browser viewer must provide. Missing these = product feels broken.

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| In-app file content display | Clicking a file in a file tree must show the file content in-app. Opening GitHub is a broken pattern — users opened the viewer specifically to stay in-app. Every code browser (GitLab, Gitea, Sourcegraph, Forgejo) renders file content natively | LOW | Wire `FileTreeBrowser` file clicks to show content in a panel below/beside the tree, or navigate to the existing `BlobPage`. The Shiki highlighter and `CodeView` component already exist — just need to connect them. |
| Syntax highlighting | Developers identify tokens (keywords, strings, types) by color; monospace unstyled text feels unfinished and is harder to read | LOW | Already fully built in `BlobPage` via server-side Shiki (`getHighlighter` + `codeToHtml`). Needs to be wired into the slide-in pane context, which requires a fetch to the existing `/api/repos/[id]/contents` route and a `CodeView` render. |
| Line numbers | Line numbers are how developers communicate about code ("look at line 47"); a viewer without them feels like a textarea, not a code viewer | LOW | Already built in `CodeView` — the table-based renderer with `data-line-num` attributes. Available immediately once file content is fetched. |
| Back navigation from file to tree | After viewing a file, user must be able to return to the directory listing. Dead ends (no back button) = broken UX | LOW | `FileTree` (old system in `repos/file-tree.tsx`) already has an "ArrowLeft Back" button. `FileTreeBrowser` needs the same state when displaying file content. |
| File type detection and icons | Different file types warrant visual differentiation; `FileJson` vs `FileCode` vs `FileImage` sets user expectations before they click | LOW | Already implemented in both `FileTree` and `FileTreeBrowser` with `getFileIcon()`. Consistent, no work needed. |
| Breadcrumb navigation | Path context tells users where they are in a deep directory structure. Essential when navigating monorepos or large codebases | LOW | Both tree systems have breadcrumbs. `FileTreeBrowser` shows `owner/repo > dir > subdir`. `viewer/breadcrumbs.tsx` exists for the full-page viewer. Only needs consistent styling. |
| Binary file graceful handling | Large binaries (images, fonts, compiled artifacts) cannot be rendered as text; the viewer must detect and handle them without crashing | LOW | `BlobPage` already handles images (renders `<img>`) and binary files (shows size + download link). Logic is `if (!fileData.content)`. This pattern needs to be replicated in the slide-in pane file viewer. |
| Image file preview | SVG, PNG, JPG are common in repos (logos, screenshots, diagrams); text rendering an image file is a hard failure | LOW | `BlobPage` detects image extensions (`IMAGE_EXTENSIONS` set) and renders `<img src={download_url}>`. Same approach works in the pane context since GitHub's raw download URLs are public. |
| Consistent viewer behavior across all pages | A user who opens the viewer on Dashboard expects the same experience on Collections. Currently, all pages open the same `GitHubViewerPane` but file clicks all go to GitHub — the inconsistency is internal to the pane, not between pages | LOW | The fix is in `FileTreeBrowser` (shared across all pane contexts). Fix it once, all pages get consistent behavior. |
| Copy file content button | Developers frequently copy file contents to paste elsewhere (docs, tickets, AI prompts). A copy button on the file view header is the pattern on GitHub, Sourcegraph, GitLab | LOW | Add a clipboard button to the file content view within the pane. `navigator.clipboard.writeText(content)` — the decoded text content is already available from the API response. The copy-with-confirmation pattern (icon swap to checkmark for 2s) already exists in `CloneOptions` in `GitHubViewerPane`. |

### Differentiators (Competitive Advantage)

Features that go beyond GitHub's own viewer and add RepoVault-specific value.

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Unified viewer: same experience in pane and full-page | Competitors (Astral, GitStar) link to GitHub for everything. Having the identical experience whether you click a repo from Dashboard or navigate to `/{owner}/{repo}` is a UX coherence differentiator | MEDIUM | The viewer components (`CodeView`, `FileHeader`) are already shared between the slide-in pane (`BlobPage`) and the full-page viewer. The gap is the pane's `FileTreeBrowser` not using them for file display. |
| Neon cyberpunk file viewer styling | GitHub's code viewer is neutral grey. A file viewer with the RepoVault neon palette (cyan line numbers, pink highlights on selected lines, dark background with glow) creates a distinctive experience users will notice and remember | LOW | `CodeView` already applies `bg-[#0d0d1a]`, `text-[#555577]` (muted line numbers), and `bg-[#1a1a3a]` (highlighted line background). Consistent application in the pane context just requires rendering the same `CodeView` component. |
| Line-range highlighting via `#L{n}-L{m}` URL hash | Developers share specific code sections; GitHub supports `#L10-L20`. The `CodeView` component already parses `#L{n}` hashes and scrolls to the line. In the full-page viewer this is addressable via URL. In the pane context, hash-based linking is blocked by the overlay nature — but copy-to-GitHub-permalink is a viable escape hatch | LOW (full-page, already done) / MEDIUM (pane context — no URL hash available) | Full-page viewer already has this. For the pane, offer a "Copy permalink" button that links to `github.com/{owner}/{repo}/blob/{branch}/{path}#L{line}` — the standard GitHub permalink format. |
| Unified card styling across repo list contexts | Dashboard cards vs Collection cards vs Trending cards vs Project cards have slight visual inconsistencies (border colors, stat display order, action button presence). Unifying the card component reduces cognitive load as users navigate between pages | MEDIUM | Currently: `repo-card.tsx` (dashboard), `project-repo-card.tsx` (projects), trending cards (inline in `trending-client.tsx`). Standardizing means one canonical card component with variant props. This is a styling/component consolidation, not a feature addition. |
| File history quick-link in pane | Seeing a file's commit history without leaving the pane adds value GitHub's own mobile app lacks. The `FileHeader` already has a `History` icon linking to `/{owner}/{repo}/commits?path={filePath}` — expose this in the pane file view | LOW | The `FileHeader` component is used in `BlobPage`. For the pane file view, include file metadata (name, size, language) and a history link (opens full-page commits view). |

### Anti-Features (Commonly Requested, Often Problematic)

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| Inline file editing in the slide-in pane | Users see file content and want to edit it; the full-page viewer already has Monaco editing | The slide-in pane is constrained width (~780px max) and overlays the page; Monaco editor needs focus management and Ctrl+S handling that conflicts with the pane's Escape-to-close behavior. The full-page viewer already solves editing correctly. | In the pane file view, add an "Edit" button that navigates to `/{owner}/{repo}/blob/{branch}/{path}` (the full-page editor). One click, no pane complexity. |
| Virtual file tree (expand-all / collapse-all) | Power users want to see the whole tree at once | GitHub's own API does offer a recursive tree (`GET /repos/{owner}/{repo}/git/trees/{sha}?recursive=1`) but repos can have thousands of files; rendering all at once causes layout jank and overwhelming DOM. Large repos return `truncated: true`. | The existing two-level expand-on-click pattern in `FileTreeBrowser` is correct. Show a "View full tree" link that opens the full-page tree view for large repos. |
| Diff view between any two commits in pane | Commit history lists are visible; users want to click two commits and see a diff | Diff rendering is a significant surface area: GitHub-style split/unified views, large file handling, binary detection. The full-page `BlobContent` already has diff mode but only for edit comparison (original vs modified), not commit-to-commit. | Link individual commits to `github.com/{owner}/{repo}/commit/{sha}` — the diff is rich and correct on GitHub. Don't replicate it. |
| File search across repo | Users familiar with VS Code Cmd+P want fuzzy file search | Requires indexing the full tree (API rate limit: recursive tree fetch for large repos is heavy) and a search UI; GitHub's own fuzzy finder is backed by a dedicated search service | Link to `github.com/{owner}/{repo}/find/{branch}` which opens GitHub's built-in fuzzy finder — already the standard |
| Tabs remembered across repo changes | When user opens a different repo, stay on the same tab (e.g., stay on Issues) | Different repos have different data freshness; switching repos and landing on a stale Issues tab from the previous repo's context causes confusion | Default to README tab on each new repo open — the most universally applicable starting point |

---

## Feature Dependencies

```
In-pane file content display
    └──requires──> File content fetch (GET /api/repos/[id]/contents?path=)
                       └──already exists──> Returns base64 content, size, sha, download_url
    └──requires──> Syntax highlighting in pane context
                       └──option A──> Server-side: call existing /api/repos/[id]/file-highlight (need to create)
                       └──option B──> Client-side: fetch raw text, use shiki in browser (adds ~2MB bundle)
                       └──option C──> Shiki already runs server-side in BlobPage; add a new API route
                                         that returns pre-highlighted HTML for pane use
    └──requires──> CodeView component (already exists in viewer/code-view.tsx)
    └──requires──> Binary/image detection (already in BlobPage — extract to shared utility)
    └──enhances──> Copy file content button (needs decoded text, available from fetch)
    └──enhances──> File history link (needs owner/repo/branch/path — all available in pane context)

Back navigation from file to tree
    └──requires──> File view state in FileTreeBrowser (currently state machine only has tree view)
    └──requires──> "Back" button renders when viewingFile !== null

Unified card styling
    └──requires──> Audit of all card components (repo-card, project-repo-card, trending card)
    └──conflicts──> Project card has drag-handle for sortable — cannot be fully unified
    └──approach──> Extract shared visual tokens (border colors, stat display) not full component merge

Consistent viewer behavior across pages
    └──requires──> Fix FileTreeBrowser file clicks (single change, all pages benefit)
    └──no new infrastructure──> All pages already use FileTreeBrowser via GitHubViewerPane
```

### Dependency Notes

- **Syntax highlighting in pane context is the key architectural decision:** The full-page `BlobPage` runs Shiki server-side because it is a Server Component. The slide-in pane `GitHubViewerPane` is a Client Component — Shiki cannot run in it directly. The cleanest solution is a new API route (`GET /api/repos/[id]/highlight?path=&branch=`) that returns pre-highlighted HTML, letting the pane render `CodeView` the same way `BlobPage` does. This keeps the bundle small and reuses the existing `getHighlighter()` singleton.

- **Fixing FileTreeBrowser fixes all pages simultaneously:** Because `GitHubViewerPane` (used on Dashboard, All Repos, Collections, Trending) and `InlineGitHubViewer` (used on Projects) both import and render `FileTreeBrowser`, fixing the file click behavior in `FileTreeBrowser` alone propagates the fix to all contexts with zero changes to the page-level components.

- **Card unification is independent:** Card styling unification has no dependency on the file viewer work. It can proceed in parallel or be scheduled after viewer work is stable.

---

## MVP Definition (for Viewer Consistency + In-App File Viewing milestone)

### Launch With (v1)

Core viewer gap closure — the features that justify the milestone:

- [ ] In-pane file content display with syntax highlighting — replace `window.open()` with in-pane file view
- [ ] Back navigation from file view to directory listing
- [ ] Binary file handling in pane (show size + download link, not a crash or empty view)
- [ ] Image file preview in pane (render `<img>` for png/jpg/gif/svg/webp/ico)
- [ ] Copy file content button on pane file view
- [ ] Consistent file viewer behavior across Dashboard, All Repos, Collections, Trending, Projects

### Add After Validation (v1.x)

Value-adds once the core is working:

- [ ] File history quick-link from pane file view header
- [ ] Copy GitHub permalink button (for line-range sharing from pane context)
- [ ] Unified card styling — standardize border colors, stat order across repo-card variants

### Future Consideration (v2+)

Deferred because they require significant scope or architectural work:

- [ ] In-pane file editing (navigate to full-page editor instead — cleaner UX boundary)
- [ ] Fuzzy file search across repo (GitHub's finder is better; link to it)
- [ ] Recursive tree view for large repos (API rate cost + DOM performance risk)

---

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| In-pane file content display | HIGH | MEDIUM | P1 |
| Syntax highlighting in pane | HIGH | MEDIUM | P1 |
| Back navigation in pane file view | HIGH | LOW | P1 |
| Binary/image handling in pane | HIGH | LOW | P1 |
| Copy file content button | MEDIUM | LOW | P1 |
| Consistent behavior all pages | HIGH | LOW (single fix in FileTreeBrowser) | P1 |
| File history link in pane | MEDIUM | LOW | P2 |
| Copy GitHub permalink | MEDIUM | LOW | P2 |
| Unified card styling | LOW | MEDIUM | P2 |
| In-pane file editing | LOW | HIGH | P3 (anti-feature) |
| Fuzzy file search in pane | LOW | HIGH | P3 (anti-feature) |

**Priority key:**
- P1: Required for milestone to be meaningful
- P2: Good to have; add when P1 is complete
- P3: Deliberately deferred or anti-feature

---

## Competitor Feature Analysis

| Feature | GitHub.com | Sourcegraph | GitLab | RepoVault (current) | RepoVault (target) |
|---------|------------|-------------|--------|---------------------|--------------------|
| In-app file display | Yes (full page) | Yes (full page) | Yes (full page) | Full-page only; pane opens GitHub | In-pane + full-page |
| Syntax highlighting | Shiki (server) | CodeMirror | Rouge | Server-side Shiki (full-page only) | Shiki in both contexts |
| Line numbers | Yes, clickable | Yes | Yes | Yes (full-page only) | Both contexts |
| Line-range highlighting | Yes (#L10-L20) | Yes | Yes | Full-page only | Full-page (existing) + permalink copy in pane |
| Copy content button | Yes | Yes | Yes | Not in pane file view | Add to pane file view |
| Binary/image handling | Yes | Yes | Yes | Full-page only | Both contexts |
| Back to tree navigation | Breadcrumbs | Breadcrumbs | Breadcrumbs | Only in full-page | Both contexts |
| Edit in-browser | github.dev link | No | Yes (Web IDE) | Monaco (full-page) | Link to full-page editor from pane |
| Consistent cross-page behavior | N/A (one surface) | N/A | N/A | Inconsistent | Consistent |

**Key observation:** All professional code hosting platforms show file content in-app. The current behavior of opening GitHub.com for every file click is unique to RepoVault's pane context and is the most visible quality gap. The fix is medium complexity (new API route + state machine addition to FileTreeBrowser) with high visibility impact.

---

## Implementation Notes

### The Core Fix: FileTreeBrowser File Clicks

`FileTreeBrowser.tsx` `FileRow.handleClick()` currently:
```typescript
// line 325-335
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

Target behavior: when a file is clicked, fetch and display content in a new view state within `FileTreeBrowser`. The component already manages `currentPath` state for directory navigation. Add a parallel `viewingFile: { path, content, highlightedHtml, size, language } | null` state. File click sets `viewingFile`; a back button clears it.

### API Route for Highlighted Content

A new route `GET /api/repos/[id]/file-content?path=&branch=` should:
1. Fetch file from GitHub API (content + metadata)
2. Decode base64 content
3. Run Shiki `codeToHtml()` server-side
4. Return `{ content, highlightedHtml, size, lineCount, language, downloadUrl, sha }`

This mirrors what `BlobPage` does inline but as a JSON API, making it consumable by the client-side `FileTreeBrowser`.

### Pane File View Component

Once `FileTreeBrowser` receives highlighted content, render:
- File name + path breadcrumb
- Back button (ArrowLeft, returns to directory listing)
- File metadata row: size, line count, language badge, copy button, open-on-GitHub link
- `CodeView` component (already exists at `components/viewer/code-view.tsx`) with the `highlightedHtml` and `lineCount` props

The `CodeView` component is already designed for this: it accepts `{ html, lineCount }` and renders the table-based syntax-highlighted view with clickable line numbers.

### Card Styling Unification Approach

The three repo card contexts have these visual differences:
- `repo-card.tsx`: neon-pink border, stars+forks+language+tags, `GitHubViewerPane` on click
- `project-repo-card.tsx`: purple border, drag handle, notes button, no viewer on click
- Trending cards: orange-tinted, no local DB id, reason text

Unification approach: extract a `RepoCardBase` with shared tokens (background, stat display, description clamp) and allow each context to pass an `actions` slot and `borderColor`. Do not force project cards into the same component since the drag handle behavior is fundamentally different.

---

## Sources

- Codebase audit: `E:/Projects/tp1/src/` — HIGH confidence; all viewer components read directly
- [GitHub Blog: Crafting a better, faster code view](https://github.blog/engineering/architecture-optimization/crafting-a-better-faster-code-view/) — GitHub's own architecture rationale for their code viewer; MEDIUM confidence
- [GitHub Docs: Creating permanent links to code snippets](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/creating-a-permanent-link-to-a-code-snippet) — permalink format `#L{n}-L{m}`; HIGH confidence (official docs)
- [Monaco Editor](https://microsoft.github.io/monaco-editor/) — confirmed read-only mode available; editing deferred from pane to full-page; HIGH confidence
- [Shiki](https://github.com/microsoft/monaco-editor) — server-side highlighting; already in use in the codebase via `lib/shiki.ts`; HIGH confidence (direct codebase inspection)

---

*Feature research for: RepoVault — in-app file viewer and unified repo viewing consistency*
*Researched: 2026-03-22*
