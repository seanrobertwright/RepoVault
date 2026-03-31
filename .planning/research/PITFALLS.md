# Pitfalls Research

**Domain:** In-app file viewer addition and viewer pattern unification (Next.js, Shiki, Monaco, GitHub Contents API)
**Researched:** 2026-03-22
**Confidence:** HIGH (findings grounded in direct codebase inspection + official docs; integration pitfalls verified against actual project source)

---

## Critical Pitfalls

### Pitfall 1: FileTreeBrowser Hardcodes `HEAD` — In-App Link Breaks for Non-Default Branches

**What goes wrong:**
`FileTreeBrowser` currently calls `window.open("https://github.com/${owner}/${repoName}/blob/HEAD/${item.path}", "_blank")` when a file is clicked. Changing this to link to the in-app viewer (`/[owner]/[repo]/blob/[[...path]]`) requires the branch as the first path segment — e.g., `/octocat/hello-world/blob/main/README.md`. The component has no knowledge of the current branch; it hardcodes `branch="main"` even in its own `BranchSelector` display. If a repo's default branch is `master`, `develop`, or anything other than `main`, the in-app viewer will return "File Not Found" on every click.

**Why it happens:**
The pane-based `FileTreeBrowser` was built as a browser that links out to GitHub. GitHub uses `HEAD` as a symbolic ref that resolves dynamically. The in-app viewer page resolves the branch from the URL segment directly with Octokit — it does not resolve `HEAD` as a special token.

**How to avoid:**
Pass `defaultBranch` as a prop into `FileTreeBrowser` from `GitHubViewerPane` and `InlineGitHubViewer`, which already fetch `githubInfo.defaultBranch` via the `github-info` API route. Use that value as the branch segment in the internal link: `/${owner}/${name}/blob/${defaultBranch}/${item.path}`. Also update the `BranchSelector` in `FileTreeBrowser` to receive and use the actual default branch rather than hardcoding `"main"`.

**Warning signs:**
- File viewer shows "File Not Found" consistently for repos with non-`main` default branches
- Test against a known `master`-branch repo — if it fails and `main`-branch repos succeed, this is the cause
- `BranchSelector` displays "main" even when the repo's default branch is something else

**Phase to address:**
The phase that wires `FileTreeBrowser` file clicks to the in-app viewer — do not ship the change without passing `defaultBranch` from the parent.

---

### Pitfall 2: Shiki Singleton Accumulates Instances on Hot Reload in Development

**What goes wrong:**
The existing `src/lib/shiki.ts` uses a module-level promise singleton (`let highlighterPromise: Promise<Highlighter> | null = null`). During Next.js development hot reloads, module state is re-evaluated but the previous `Highlighter` instance is never disposed. Shiki highlighters cannot be garbage-collected automatically — `dispose()` must be called explicitly. After several saves during development, multiple Highlighter instances accumulate in memory, causing dev server slowdowns and occasionally OOM crashes that are hard to diagnose.

**Why it happens:**
Shiki's official docs explicitly warn: "When you no longer need a highlighter instance, call `dispose()` to release resources — it cannot be GC-ed automatically." Next.js module-level state is re-initialized on hot reload but the old VM context's instances are not cleaned up by the GC.

**How to avoid:**
Add a `dispose` call before re-initializing in `shiki.ts`. A documented pattern is using `globalThis` to persist the instance across hot reloads in dev mode while avoiding the accumulation problem:

```typescript
// src/lib/shiki.ts
declare global { var __shikiHighlighter: Promise<Highlighter> | undefined; }
export function getHighlighter(): Promise<Highlighter> {
  if (!globalThis.__shikiHighlighter) {
    globalThis.__shikiHighlighter = createHighlighter({ themes: [...], langs: [...] });
  }
  return globalThis.__shikiHighlighter;
}
```

Using `globalThis` persists the single instance across hot reloads without creating duplicates.

**Warning signs:**
- Dev server gets progressively slower after saving files repeatedly
- Memory usage climbs steadily during development sessions
- Highlight requests noticeably lag after 20+ hot reloads in a session

**Phase to address:**
Immediately — before shipping the file viewer to any user. Fix the singleton pattern in `shiki.ts` as one of the first steps of the viewer phase, not as a later polish item.

---

### Pitfall 3: Files Between 1 MB and 100 MB Return Empty `content` — Silently Treated as Binary

**What goes wrong:**
The GitHub Contents API returns an empty `content` field with `encoding: "none"` for files between 1 MB and 100 MB when using the default JSON media type. The current blob page (`/[owner]/[repo]/blob/[[...path]]`) checks `if (!fileData.content)` and renders a "Binary file (X KB) — Download" message. This means a 2 MB TypeScript or Python source file appears as "binary" with no viewable content — a confusing and incorrect result for the user.

**Why it happens:**
The `octokit.rest.repos.getContent()` call in the blob page does not set `Accept: application/vnd.github.raw+json`. Without this header, GitHub returns base64-encoded `content` only for files ≤1 MB. The blob page was written for typical source files and the 1 MB edge case was not handled.

**How to avoid:**
For files between 1 MB and 100 MB, use the raw media type endpoint. After detecting that `fileData.content` is empty and `fileData.size > 0` (meaning it's not actually a binary but a large text file), make a second fetch with `Accept: application/vnd.github.raw+json` to retrieve the raw text. Apply a hard cap (e.g., 500 KB decoded) before passing content to Shiki — very large files highlighted line-by-line in the table DOM will cause browser jank. For files over 100 MB, keep the download-only UI.

**Warning signs:**
- Large source files (lock files, generated code, minified JS bundles) in the tree show "Binary file"
- `fileData.size` shows a value like 1.2 MB but `fileData.content` is an empty string
- User reports they cannot view a file that is clearly text on GitHub

**Phase to address:**
File viewer implementation phase — add the large-file fallback fetch and the size-cap on rendering before the feature ships.

---

### Pitfall 4: Shiki Rendering Very Large Files Locks the Browser Tab

**What goes wrong:**
The `CodeView` component renders highlighted code as an HTML table with one `<tr>` per line. Files with 5,000+ lines (common for minified output, lock files, generated code, or large configs) create DOM tables with thousands of rows. React's reconciliation for a 5,000-row table is expensive on initial mount and catastrophic on any update. The browser tab will freeze for several seconds or crash on mobile.

**Why it happens:**
Shiki server-side highlighting is fast. The bottleneck is client-side DOM — React renders every `<tr>` as a real DOM node. A 10,000-line file produces 10,000 table rows, each with two cells. This works fine in a GitHub-like app with virtualization; without it, it causes jank on any hardware.

**How to avoid:**
Add a line count threshold before the viewer: if `lineCount > 2000`, render only the first 2000 lines with a "Showing first 2000 of N lines — download to view full file" notice. This avoids the DOM bloat without requiring virtualization infrastructure. The threshold should be configurable as a constant, not hardcoded across the component tree.

Alternatively, implement windowed rendering using CSS `content-visibility: auto` on table rows — a CSS-only approach that does not require a virtualization library and degrades gracefully.

**Warning signs:**
- Browser tab freezes when opening `package-lock.json` or similar large files
- Performance profiler shows React render taking >1 second for a file open
- `lineCount` reported in `FileHeader` is over 3,000 for files the user clicks

**Phase to address:**
File viewer phase — establish the line truncation constant before the feature ships. Do not defer this to polish; it will affect first-time user experience.

---

### Pitfall 5: Viewer Pattern Divergence — Four Dashboard Pages Each Pass Different Props

**What goes wrong:**
`GitHubViewerPane` is used on 4 pages (dashboard, all-repos, collections, trending) and `InlineGitHubViewer` is used on projects — a total of 5 entry points. Each page passes `RepoCardData` or custom props with slightly different shapes. If a unified change is made to `FileTreeBrowser` (e.g., adding `defaultBranch` prop), it must be plumbed through all 5 call sites. Missing even one causes a TypeScript prop error or — if `defaultBranch` has a default value — a silent wrong-branch bug for repos on that page.

**Why it happens:**
`GitHubViewerPane` is a large component that composes many sub-components. Its props are the union of all sub-component needs. When one sub-component gains a new required prop, the change ripples from the sub-component → `GitHubViewerPane` (or `InlineGitHubViewer`) → each page that renders the pane. This is a prop-drilling refactor, not an isolated component change.

**How to avoid:**
When adding `defaultBranch` (or any new prop) to `FileTreeBrowser`, add it as an optional prop with a fallback to `"main"` during the transition, then immediately update all 5 call sites in the same commit. Run TypeScript build (`tsc --noEmit`) after to confirm all sites are satisfied. The call sites are:

1. `dashboard-client.tsx` → `GitHubViewerPane`
2. `all-repos-client.tsx` → `GitHubViewerPane`
3. `collections/[id]/collection-detail-client.tsx` → `GitHubViewerPane`
4. `trending/trending-client.tsx` → `GitHubViewerPane`
5. `projects/[id]/project-detail-client.tsx` → `InlineGitHubViewer`

`GitHubViewerPane` already fetches `githubInfo` (which includes `defaultBranch`) on mount — pass it down once resolved, rendering the `FileTreeBrowser` only after `githubInfo` is available (it currently waits for the info fetch anyway).

**Warning signs:**
- TypeScript reports no errors but some pages open the file viewer with `main` hardcoded while others correctly use the actual default branch
- `InlineGitHubViewer` (projects page) is forgotten when updating the pane-based viewer — it has a different component tree
- New prop works on dashboard but not on collections page

**Phase to address:**
Viewer unification phase — treat the 5 call sites as a required checklist, not optional follow-up.

---

### Pitfall 6: Monaco and Shiki Load on the Same Page — Bundle Collision

**What goes wrong:**
The full-page viewer (`/[owner]/[repo]/blob/...`) already uses both Shiki (server-side, for read view) and Monaco (client-side, for edit mode via `dynamic(() => import("@monaco-editor/react"), { ssr: false })`). Monaco's dynamic import is correctly deferred, but both the Monaco bundle (~2 MB) and the Shiki output HTML (which can be large for big files) are loaded on the same page. If the viewer is extended to also load Monaco in the pane context (e.g., adding edit support to the pane's code tab), Monaco's 2 MB bundle will be pulled into dashboard pages that previously had none of it.

**Why it happens:**
`BlobContent` is a client component that imports `CodeEditor` which imports Monaco dynamically. This is currently isolated to the `(viewer)` route group. If `BlobContent` or an equivalent is moved or duplicated into the pane, Monaco will follow it into the dashboard bundle.

**How to avoid:**
Keep Monaco imports strictly within the `(viewer)` route group (`src/app/(viewer)/`). Do not use `BlobContent` from `components/viewer/` inside the pane-based viewer — instead create a separate read-only view component for the pane that uses only the Shiki HTML. The pane is a read-only viewer; Monaco edit capability belongs only in the full-page route. The two viewers serve different purposes and should share Shiki highlighting logic but NOT Monaco.

If in-pane editing is ever needed, it must be gated with `next/dynamic` with `ssr: false` at the pane level, not imported transitively through shared components.

**Warning signs:**
- Dashboard page bundle size increases significantly (>500 KB) after adding file viewing to the pane
- Network tab on dashboard shows `monaco-editor-core.js` loading even before the viewer pane is opened
- Lighthouse performance score drops on the dashboard after adding pane file viewing

**Phase to address:**
Viewer unification phase — maintain a strict boundary: read-only view in the pane (Shiki HTML only), full editor in the `/blob/` route only.

---

### Pitfall 7: `dangerouslySetInnerHTML` with Shiki Output on Untrusted File Content

**What goes wrong:**
`CodeView` renders highlighted HTML with `dangerouslySetInnerHTML={{ __html: lineHtml }}`. Shiki produces HTML from file content fetched via the GitHub API. A malicious repo could contain a file with content specifically crafted to escape Shiki's HTML escaping and inject script tags. While Shiki escapes code content for display, its output is HTML and rendering it unsanitized creates an XSS risk if Shiki's escaping has any edge cases.

**Why it happens:**
Shiki is trusted to escape code content correctly. In practice, Shiki's HTML output wraps tokens in `<span>` tags with inline styles — it does escape `<` and `>` inside code tokens. However, the trust surface is: GitHub API response → base64 decode → Shiki → HTML → `dangerouslySetInnerHTML`. Any bug in that chain (or a future Shiki version with a regression) bypasses React's built-in XSS protections.

**How to avoid:**
This risk is LOW for a personal single-user tool where the user controls which repos are in their vault. Document the trust model clearly: the viewer renders content from repos the authenticated user has access to. If the app ever adds shared vaults or public viewer modes, add DOMPurify sanitization to `CodeView` before rendering.

For now: do NOT add `DOMPurify` as unnecessary complexity for a personal tool. Instead, ensure the blob page Server Component only fetches content for authenticated users' accessible repos — already enforced by the NextAuth session guard (`redirect("/login")` if no session).

**Warning signs:**
- Feature proposal to add public-access or shared-vault file viewing — this changes the trust model and requires sanitization
- Any use of `dangerouslySetInnerHTML` with non-Shiki-processed content (raw GitHub file content directly)

**Phase to address:**
Viewer implementation phase — document the trust model in a code comment. Revisit if viewer is ever exposed to unauthenticated users.

---

## Technical Debt Patterns

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| `FileTreeBrowser` links to GitHub.com for file content | Feature already works; no viewer to link to | Every file click opens a new tab outside the app; breaks the unified in-app experience | Not acceptable for this milestone — the whole point is in-app viewing |
| `branch="main"` hardcoded in `FileTreeBrowser` | Simple code | Wrong branch for any repo with a non-`main` default; files not found | Not acceptable after unification |
| No line count cap in `CodeView` | Simpler implementation; no truncation UX to design | Browser freeze on large files; poor first impression for any user who opens a lock file | Not acceptable — add the cap before shipping |
| Module-level shiki singleton (current implementation) | Simple; avoids re-creation | Memory accumulation in dev mode after repeated hot reloads; OOM risk in long sessions | Acceptable only if the `globalThis` pattern is used instead |
| Sharing `BlobContent` component between pane and full-page viewer | Code reuse | Pulls Monaco into dashboard bundle; increases dashboard page weight by ~2 MB | Never acceptable — the pane needs a read-only-only variant |

---

## Integration Gotchas

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| GitHub Contents API for files >1 MB | Treating `content: ""` as a binary file indicator | Check `size` — if size > 0 and `content` is empty, it's a large text file needing `Accept: application/vnd.github.raw+json`; only treat as binary if extension is in a known binary extension list |
| Shiki `codeToHtml` output in `CodeView` | Assuming Shiki always produces `<span class="line">` wrappers | Shiki 4.x uses `transformerMetaHighlight` and other transformers that change output structure; test the line-parsing regex against the actual Shiki version in use, not documentation examples |
| `octokit.rest.repos.getContent()` for the viewer | Not handling the `Array.isArray(data)` case — calling the blob viewer page for a directory path | The blob page already redirects to the tree page for directories — preserve this redirect when adding new path handling |
| `InlineGitHubViewer` in projects page | Only updating `GitHubViewerPane` but forgetting the parallel `InlineGitHubViewer` component | Both are separate implementations of the same concept; any feature added to one must be added to both or they diverge further |
| Monaco `dynamic` import in `BlobContent` | Importing `BlobContent` from a shared `components/viewer/` location into the pane | Monaco loads with the first import, even behind `dynamic()`, if the parent component is not also dynamically imported; keep `BlobContent` in the `(viewer)` route only |

---

## Performance Traps

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| Shiki highlighting very large files (5000+ lines) | Browser tab freezes 2–10 seconds on file open; `<table>` with thousands of rows | Add a `MAX_LINES = 2000` cap in the blob page Server Component before passing to `CodeView`; render truncation notice | Immediately on any lock file or generated code file |
| Monaco lazy-loading on every viewer open in pane | 2 MB bundle downloads on first pane file open, even for read-only viewing | Keep Monaco out of pane entirely; only Shiki HTML in pane; Monaco only in `/blob/` route | The moment `BlobContent` or `CodeEditor` is imported in the pane context |
| Shiki `getHighlighter()` called per request without singleton | New highlighter instance created per file request; 500ms+ cold start per view | Already mitigated by module-level promise; make it `globalThis`-based to survive hot reloads | During dev with hot reloads — not production |
| `dangerouslySetInnerHTML` re-renders on every parent state update | `CodeView` flickers or re-renders when unrelated pane state changes | Wrap `CodeView` in `React.memo` or ensure `html` prop is stable (it comes from server render, so it is stable) | If the highlighted HTML string is computed client-side and triggers on every render |

---

## Security Mistakes

| Mistake | Risk | Prevention |
|---------|------|------------|
| Rendering Shiki output for files from unauthenticated sessions | XSS via crafted file content | The blob page Server Component redirects to `/login` if no session; never remove this guard |
| Fetching `download_url` content client-side and rendering it | XSS — `download_url` is a CDN URL with raw file bytes, no escaping | Never render `download_url` content directly; always proxy through the server-side contents route which controls content type |
| Exposing `sha` and branch names in pane client state | Low risk individually but sha + branch reveals repo state | Acceptable for a personal tool where the user owns the repos; reassess if app goes multi-tenant |
| Using `window.open` (existing pattern) for file links | No security risk for GitHub.com URLs | When switching to in-app navigation (`router.push`), ensure the path is validated (owner/repo come from trusted DB records, not user input) |

---

## UX Pitfalls

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| File click in the pane opens a new browser tab (current behavior) | Jarring context switch; user loses their place in the dashboard | Replace with `router.push()` to the internal viewer route; use `target="_blank"` only for explicit "Open on GitHub" buttons |
| No loading state when Shiki-highlighted file loads in pane | Blank panel or stale content visible while navigating to the new page | The `/blob/` page is a Server Component that blocks until Shiki finishes; Next.js shows a loading state if a `loading.tsx` is defined in the route — add one |
| Breadcrumb links in `CodeView` navigate away from the dashboard pane | User expects breadcrumb to go up in the file tree, but it navigates to the full-page tree view | The full-page `Breadcrumbs` component links to `/[owner]/[repo]/tree/...` — acceptable for the full-page viewer, but if breadcrumbs are ever added to a pane-based viewer, they must use a pane-internal navigation callback |
| `BranchSelector` shows "main" regardless of actual default branch | User tries to switch branches but starts from the wrong base | Pass actual `defaultBranch` from `githubInfo` into `BranchSelector` |
| File viewer in pane has edit (Monaco) while standalone viewer also has edit | Two separate edit paths; changes in pane can conflict with user's mental model | Pane is read-only; standalone viewer has full edit with Ctrl+S / commit flow; document this distinction clearly in UI (e.g., "View on full page to edit" link) |

---

## "Looks Done But Isn't" Checklist

- [ ] **In-app file links:** Clicking a file in the pane opens the in-app viewer — verify this works for repos with `master` default branch, not just `main`
- [ ] **Large file guard:** Verify `package-lock.json` (typically 50,000+ lines) opens as a truncated view, not a frozen tab
- [ ] **Binary file detection:** Verify `.wasm`, `.png`, `.exe` files show the download-only UI, not a blank or error state
- [ ] **Files 1–100 MB:** Verify a file between 1 MB and 100 MB (e.g., a large dataset or generated file) shows a meaningful message, not "Binary file"
- [ ] **All 5 pane call sites updated:** After any prop change to `FileTreeBrowser` or `GitHubViewerPane`, run `tsc --noEmit` and confirm no errors on dashboard, all-repos, collections, trending, and projects pages
- [ ] **Monaco not in dashboard bundle:** Open the dashboard page in production build and confirm `monaco` does not appear in the network waterfall until the `/blob/` route is visited
- [ ] **Shiki singleton persists across hot reloads:** After 10 dev-mode saves, confirm dev server response time for file highlighting has not degraded
- [ ] **`InlineGitHubViewer` parity:** Any feature added to the pane viewer's code tab also appears in the projects page's inline viewer

---

## Recovery Strategies

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| Wrong branch in file links (HEAD vs actual default) | LOW | Add `defaultBranch` prop to `FileTreeBrowser`; update all 5 pane call sites; one-line change per call site |
| Shiki singleton accumulation in dev | LOW | Switch module-level `let` to `globalThis.__shikiHighlighter` pattern; no API changes needed |
| Browser freeze on large files | MEDIUM | Add `MAX_LINES` constant to blob page Server Component; render first N lines + truncation notice; requires UI copy decision |
| Monaco pulled into dashboard bundle | MEDIUM | Identify the import path that caused the leak; extract a `ReadOnlyCodeView` component that imports only `CodeView` (Shiki), not `BlobContent` (Monaco); update pane to use read-only variant |
| Files 1–100 MB treated as binary | MEDIUM | Add a second fetch with raw media type after detecting `content === ""` and `size > 1048576`; add result size check before passing to Shiki |

---

## Pitfall-to-Phase Mapping

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| Wrong branch (hardcoded `main`) | Viewer unification — first task | Click file in a `master`-branch repo; confirm URL contains `master`, not `main`, and file loads correctly |
| Shiki singleton hot reload accumulation | Viewer implementation — before any Shiki usage expansion | Save a file 15 times in dev; highlight a file after each save; confirm response time is stable |
| Files 1–100 MB shown as binary | Viewer implementation | Navigate to a repo containing a file over 1 MB; verify text content is visible (not download-only) |
| Very large file browser freeze | Viewer implementation | Open `package-lock.json` in any repo; verify page does not freeze and truncation notice appears |
| Viewer pattern divergence (5 call sites) | Viewer unification | Run `tsc --noEmit` after all pane prop changes; open each of the 5 pages and click a file |
| Monaco in dashboard bundle | Viewer unification — maintain route boundary | `next build` output — confirm no `monaco` chunk in dashboard page bundle |
| XSS via Shiki output for unauthenticated access | Viewer implementation | Confirm `/login` redirect fires if session cookie is cleared while on a blob page |
| InlineGitHubViewer parity gap | Viewer unification | Open a file from the projects page; confirm same behavior as dashboard pane |

---

## Sources

- Direct codebase inspection: `src/components/github-viewer/FileTreeBrowser.tsx` (line 331 — `window.open` to `github.com/blob/HEAD/`), `src/components/github-viewer/GitHubViewerPane.tsx`, `src/components/projects/inline-github-viewer.tsx`, `src/app/(viewer)/[owner]/[repo]/blob/[[...path]]/page.tsx`, `src/lib/shiki.ts`, `src/components/viewer/blob-content.tsx`, `src/components/viewer/code-view.tsx` (HIGH confidence — direct inspection)
- [Shiki Best Performance Practices](https://shiki.style/guide/best-performance) — singleton pattern, `dispose()` requirement (HIGH confidence, official docs)
- [GitHub REST API — Repository Contents](https://docs.github.com/en/rest/repos/contents) — 1 MB / 100 MB file size limits, `encoding: "none"` for large files, raw media type requirement (HIGH confidence, official docs)
- [Next.js App Router — Singleton Inconsistency Issue #65350](https://github.com/vercel/next.js/issues/65350) — module-level singletons vs. `globalThis` for dev hot reload (MEDIUM confidence, official repo issue)
- [Shiki instances not disposed on hot reload — slidev/slidev #1786](https://github.com/slidevjs/slidev/issues/1786) — real-world confirmation of accumulation issue (MEDIUM confidence, community issue report)
- [Monaco editor bundle size — react-monaco-editor/react-monaco-editor #299](https://github.com/react-monaco-editor/react-monaco-editor/issues/299) — 2 MB bundle size confirmation (MEDIUM confidence, community discussion)
- [Common mistakes with the Next.js App Router — Vercel Blog](https://vercel.com/blog/common-mistakes-with-the-next-js-app-router-and-how-to-fix-them) — client component state loss patterns (MEDIUM confidence)
- [Using dangerouslySetInnerHTML safely — DEV Community](https://dev.to/hijazi313/using-dangerouslysetinnerhtml-safely-in-react-and-nextjs-production-systems-115n) — XSS risk documentation (MEDIUM confidence)
- [Shiki Bundles guide](https://shiki.style/guide/bundles) — full bundle 6.4 MB minified, lazy load per-language recommendation (HIGH confidence, official docs)

---
*Pitfalls research for: RepoVault — in-app file viewer addition and viewer pattern unification*
*Researched: 2026-03-22*
