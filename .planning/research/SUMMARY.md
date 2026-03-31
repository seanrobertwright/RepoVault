# Project Research Summary

**Project:** RepoVault — In-App File Viewer and Unified Viewer Consistency
**Domain:** Syntax-highlighted code browser / repository management dashboard
**Researched:** 2026-03-22
**Confidence:** HIGH

## Executive Summary

RepoVault already has two fully functional file viewer systems that evolved independently: a full-page viewer (`/(viewer)/[owner]/[repo]/blob/...`) with server-side Shiki highlighting, Monaco editing, and correct in-app routing; and a slide-in pane system (`GitHubViewerPane` + `FileTreeBrowser`) used on all dashboard pages that breaks at the final step — file clicks unconditionally call `window.open()` to GitHub.com. The milestone is not about building a new viewer. It is about closing that single gap and making both systems deliver the same experience. All required infrastructure (Shiki singleton, `CodeView`, `/api/github/blob` endpoint, `BlobContent`) already exists.

The recommended approach is additive and surgical. Two new files are created (`FileContentPanel.tsx`, `use-file-content.ts`), three files are modified (`FileTreeBrowser`, `GitHubViewerPane`, `InlineGitHubViewer`), and no new packages are installed. The stack question reduces to a theme change: switching from `github-dark` to `synthwave-84` with a background `colorReplacements` override to align with the app's cyberpunk palette — a one-line change in `src/lib/shiki.ts`. The Shiki singleton is moved to `globalThis` to prevent hot-reload accumulation in development.

The primary risk is breadth of side-effects: `FileTreeBrowser` is rendered in five distinct page contexts (Dashboard, All Repos, Collections, Trending, and Projects via `InlineGitHubViewer`). Any prop added must be threaded through all five call sites and verified with `tsc --noEmit`. A secondary risk is performance: large files (lock files, generated code) must be capped at 2,000 lines before Shiki rendering to prevent browser freezes, and Monaco must remain strictly isolated to the `/(viewer)` route to prevent a 2 MB bundle leak into dashboard pages.

---

## Key Findings

### Recommended Stack

No new packages are required. `shiki@4.0.2` is already installed and has a working singleton implementation in `src/lib/shiki.ts`. `@monaco-editor/react@4.7.0` is already installed for Phase 3 editing. `react-resizable-panels`, `@tanstack/react-virtual`, `lucide-react`, and all other dependencies are present and functional.

The only change is a theme swap in `src/lib/shiki.ts`: `"github-dark"` becomes `"synthwave-84"` with `colorReplacements: { "#262335": "#16162a" }` to match the app's `--background-card`. The `synthwave-84` theme ships bundled in Shiki 4.x — no install needed. Token colors (cyan functions, pink variables, gold keywords, orange strings, mint tags) align closely with the app's neon CSS variable palette.

**Core technologies:**
- `shiki@4.0.2`: Server-side and singleton client-side syntax highlighting — already installed, already working, theme change only
- `@monaco-editor/react@4.7.0`: Full code editor for blob editing route — keep strictly isolated to `/(viewer)` route group; never import into pane context
- Next.js App Router: SSR for blob page (Server Component), client components for pane — architecture already established
- `/api/github/blob`: Existing API route returning `{ content (utf-8 decoded), size, sha, downloadUrl }` — use directly from the new `useFileContent` hook

**What not to add:** `react-syntax-highlighter`, `prismjs`, `highlight.js`, `DOMPurify` (current auth model does not require it), or any second syntax highlighting library.

### Expected Features

Research confirmed two distinct tiers: table stakes that close the pane's broken experience, and differentiators that exceed GitHub's own viewer.

**Must have (table stakes):**
- In-pane file content display with syntax highlighting — replace `window.open()` with `FileContentPanel`; `CodeView` already handles rendering
- Back navigation from file view to directory listing — `FileTreeBrowser` needs `viewingFile` state and a back button
- Binary file graceful handling in pane — show size + download link (logic already in `BlobPage`, extract to shared utility)
- Image file preview in pane — `<img src={download_url}>` for known image extensions
- Copy file content button in pane file view — `navigator.clipboard.writeText()` on the decoded text
- Consistent behavior across all 5 pane contexts — fix is in `FileTreeBrowser` alone; all contexts inherit it

**Should have (differentiators):**
- Neon cyberpunk file viewer styling — `synthwave-84` theme applied to pane context matches full-page viewer aesthetic
- File history quick-link from pane file view header — links to full-page commits view
- Copy GitHub permalink button — `github.com/{owner}/{repo}/blob/{branch}/{path}#L{n}` for line sharing from pane
- Unified card styling — `RepoCardBase` shared tokens across `repo-card`, `project-repo-card`, trending card (independent of viewer work)

**Defer to v2+:**
- In-pane file editing — Monaco in pane creates focus/bundle/UX problems; "Edit" button links to full-page editor instead
- Fuzzy file search across repo — API rate cost + GitHub's finder is better; link to `github.com/{owner}/{repo}/find/{branch}`
- Recursive tree view / expand-all — DOM performance and API truncation risks for large repos

### Architecture Approach

The architecture is a targeted addition to the existing `github-viewer/` component family. `FileTreeBrowser` gains an `onFileSelect` callback prop (backward-compatible — existing callers get a router fallback if the prop is absent). `GitHubViewerPane` and `InlineGitHubViewer` each hold `selectedFile: { path } | null` in local `useState` (not Zustand — this is ephemeral pane state that must not persist across sessions). When `selectedFile` is set, the Code tab renders the new `FileContentPanel` instead of `FileTreeBrowser`. The back button resets `selectedFile` to null and resets on `repo.id` change.

The full-page viewer system (`/(viewer)` route group) is already correct and requires no changes. `BlobContent`, `blob/[[...path]]/page.tsx`, and `file-tree-item.tsx` (which uses `<Link>`, not `window.open`) are left untouched.

**Major components:**
1. `useFileContent` (new hook) — fetches `/api/github/blob`, decodes content, runs client-side Shiki singleton, returns `{ content, highlightedHtml, language, size, loading, error }`
2. `FileContentPanel` (new component) — back button + breadcrumb + metadata row + `CodeView`; lives in `github-viewer/`; read-only only; no Monaco dependency
3. `FileTreeBrowser` (modified) — `onFileSelect` prop replaces `window.open`; router fallback for standalone use; `defaultBranch` prop fixes hardcoded `"main"`
4. `GitHubViewerPane` (modified) — `selectedFile` state, `onFileSelect` threading, conditional Code tab render
5. `InlineGitHubViewer` (modified) — identical pattern to `GitHubViewerPane`; must be updated in the same commit

**Build order (dependency-aware):**
Step 1: `use-file-content.ts` → Step 2: `FileContentPanel.tsx` → Step 3: Modify `FileTreeBrowser` → Steps 4/5 (parallel): Modify `GitHubViewerPane` + `InlineGitHubViewer` → Step 6 (optional): Remove dead `RepoViewerPane`

### Critical Pitfalls

1. **Hardcoded `HEAD`/`"main"` branch in `FileTreeBrowser`** — In-app blob URLs require an explicit branch segment; repos with `master` or `develop` as default return "File Not Found." Fix: pass `defaultBranch` from `githubInfo` (already fetched by the pane) as a prop into `FileTreeBrowser` before shipping any file links.

2. **Shiki singleton hot-reload accumulation** — Module-level `let highlighterPromise` creates a new instance on every dev hot reload without disposing the old one. Fix: move to `globalThis.__shikiHighlighter` pattern immediately, before expanding Shiki usage to the pane context.

3. **Large file browser freeze** — `CodeView` renders one `<tr>` per line. Files with 5,000+ lines (lock files, generated code) freeze the browser tab. Fix: cap at `MAX_LINES = 2000` in both the blob page Server Component and `FileContentPanel`; render a truncation notice.

4. **Monaco bundle leak into dashboard pages** — If `BlobContent` (which imports Monaco) is ever shared with pane code, Monaco's 2 MB bundle loads on every dashboard page load. Fix: pane uses only `FileContentPanel` + `CodeView` (Shiki HTML); Monaco stays strictly in `/(viewer)` route group. Never import `BlobContent` into pane-context components.

5. **Five call-site divergence** — Adding any prop to `FileTreeBrowser` or `GitHubViewerPane` must be applied to all five contexts: Dashboard, All Repos, Collections, Trending (all via `GitHubViewerPane`), and Projects (via `InlineGitHubViewer`). Missing one produces either a TypeScript error or a silent wrong-branch bug. Fix: run `tsc --noEmit` after every prop change; treat the five sites as a required checklist.

---

## Implications for Roadmap

Based on research, the work fits into two required phases and one optional phase.

### Phase 1: Foundation and Infrastructure

**Rationale:** The Shiki singleton fix, `defaultBranch` threading, and large-file cap are blocking correctness issues that must land before any user-visible file viewing ships. These changes are isolated to `src/lib/shiki.ts` and establish a `MAX_LINES` constant. They are low-risk and provide immediate dev-environment benefit. The `synthwave-84` theme change also belongs here as a pure `shiki.ts` modification affecting only the existing full-page viewer initially.

**Delivers:** A correct Shiki singleton that survives hot reloads; cyberpunk `synthwave-84` theme applied to the existing full-page viewer; large-file safety cap established; `defaultBranch` made available at the pane level for Phase 2.

**Addresses:** Prerequisite correctness for all viewer work; theme differentiator (FEATURES.md §Differentiators)

**Avoids:** Pitfall 1 (wrong branch), Pitfall 2 (singleton accumulation), Pitfall 3 (large file freeze)

**Research flag:** None — well-documented patterns, all verified against installed package versions.

### Phase 2: In-Pane File Viewer Core

**Rationale:** This is the primary milestone deliverable. All infrastructure from Phase 1 is in place. The build order within this phase is dependency-aware: hook first, then panel component, then tree browser modification, then pane wiring. All 5 call sites must be updated in a single commit and verified with `tsc --noEmit`.

**Delivers:** File clicks in the pane show syntax-highlighted content in-app instead of opening GitHub. Back navigation, binary/image handling, copy button, and consistent behavior across all 5 contexts ship together.

**Uses:** `useFileContent` hook → `/api/github/blob` → `getHighlighter()` singleton → `CodeView` component (all existing except the hook)

**Implements:** `FileContentPanel`, `useFileContent`, modified `FileTreeBrowser` / `GitHubViewerPane` / `InlineGitHubViewer`

**Addresses:** All P1 features from FEATURES.md (in-pane file display, syntax highlighting in pane, back navigation, binary/image handling, copy content, consistent cross-page behavior)

**Avoids:** Pitfall 4 (Monaco bundle leak — `FileContentPanel` is read-only Shiki only), Pitfall 5 (divergence — all 5 sites updated together in a single commit)

**Research flag:** One decision to validate during planning: **client-side Shiki inside `useFileContent` vs. a new server-side `/api/github/blob/highlighted` route**. Client-side is simpler for Phase 2 (200–400ms WASM cold-start on first highlight in a session). Server-side eliminates the cold-start entirely and mirrors the full-page viewer's SSR pattern. Recommend client-side for Phase 2; promote to server-side as a Phase 3 optimization if cold-start latency is observable in practice.

### Phase 3: Polish and Enhancements (optional)

**Rationale:** These are P2 features from FEATURES.md — value-adds that require Phase 2 to be stable first. Card styling unification is entirely independent of viewer work and can be scheduled here or run in parallel with Phase 2.

**Delivers:** File history quick-link in pane, copy GitHub permalink button, unified `RepoCardBase` component (optional), `loading.tsx` for blob route, `RepoViewerPane` dead-code removal, server-side highlight API route (performance optimization).

**Addresses:** P2 features (FEATURES.md §Add After Validation)

**Research flag:** None for file history link and permalink copy — straightforward additions with clear precedents in the codebase. Card unification requires an audit of three card variants before consolidating — flag for a short planning pass if this phase is included.

### Phase Ordering Rationale

- Phase 1 must precede Phase 2: Pitfall 1 (wrong branch) and Pitfall 2 (singleton accumulation) would manifest immediately in Phase 2 if not pre-fixed. The theme change is also cheapest when applied before the pane viewer exists — it only touches `shiki.ts`.
- Phase 2 is the core deliverable: the single `FileTreeBrowser` change propagates to all five dashboard contexts simultaneously, making it the highest-leverage change in the codebase.
- Phase 3 is deferred: its items have no blockers on each other and none gate Phase 2's value. They are quality and polish, not correctness.
- In-pane file editing is permanently deferred to v2+ (anti-feature per FEATURES.md research) — the read-only pane / full-edit route boundary is a deliberate architectural decision, not a gap.

### Research Flags

Phases needing a decision during planning:

- **Phase 2 (highlight strategy):** Choose client-side Shiki in `useFileContent` vs. server-side `/api/github/blob/highlighted` route. See rationale above. Client-side is recommended for Phase 2.

Phases with standard patterns (skip research-phase):

- **Phase 1:** All changes are in `shiki.ts` with verified APIs. `globalThis` singleton pattern is documented in the Next.js issue tracker and Shiki best-practices guide. `colorReplacements` is documented in the Shiki v4 official theme-colors guide.
- **Phase 3:** File history link and permalink copy follow patterns already present in `FileHeader` and `CloneOptions` components.

---

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | All packages verified by direct inspection of `node_modules` and `package.json`. `synthwave-84` confirmed bundled in installed Shiki 4.0.2. `colorReplacements` API confirmed in Shiki v4 official docs. |
| Features | HIGH | Based on direct codebase audit of all viewer components. `window.open` call confirmed at FileTreeBrowser line ~326. Competitor analysis cross-referenced against GitHub, Sourcegraph, GitLab. |
| Architecture | HIGH | All component relationships, API routes, state boundaries, and build order derived from direct source file inspection — not inferred. Response shape of `/api/github/blob` confirmed. `selectedFile` state placement justified against persisted `viewer-store.ts` scope. |
| Pitfalls | HIGH | All critical pitfalls grounded in: direct codebase inspection (branch hardcoding, singleton pattern), official docs (GitHub API 1 MB limit, Shiki dispose requirement), and confirmed Next.js issue tracker entries (singleton hot-reload behavior). |

**Overall confidence:** HIGH

### Gaps to Address

- **Client-side Shiki latency in pane:** The 200–400ms WASM cold-start on first highlight cannot be measured until Phase 2 is built. If observed, the server-side highlight route is the documented drop-in fix (ARCHITECTURE.md §Scaling).
- **`FileItem` type and `sha` field:** `FileItem` in `FileTreeBrowser` does not include `sha`, and the directory listing API does not return it. For Phase 2 read-only viewing this is a non-issue (path is sufficient). If Phase 3 ever adds in-pane editing, the type and API must be extended.
- **`RepoViewerPane` dead-code status:** The legacy 2-tab pane appears to have no active callers but this was not exhaustively verified across all import paths. Confirm before deleting in Phase 3.
- **`InlineGitHubViewer` parity:** The projects page `InlineGitHubViewer` is a separate implementation of the pane concept (6 tabs vs 7). Any feature added to `GitHubViewerPane` must also be added to `InlineGitHubViewer` or the two diverge further. Treat this as an explicit checklist item in Phase 2 planning.

---

## Sources

### Primary (HIGH confidence)

- `src/components/github-viewer/FileTreeBrowser.tsx` — `window.open` call at FileRow.handleClick; `branch="main"` hardcode confirmed
- `src/components/github-viewer/GitHubViewerPane.tsx` — 7-tab structure, Code tab renders FileTreeBrowser, `githubInfo` fetch confirmed
- `src/components/projects/inline-github-viewer.tsx` — 6-tab parallel implementation confirmed
- `src/app/(viewer)/[owner]/[repo]/blob/[[...path]]/page.tsx` — SSR Shiki flow, BlobContent wiring confirmed
- `src/lib/shiki.ts` — module-level singleton pattern; `github-dark` theme; `getLanguageFromPath` export confirmed
- `src/components/viewer/code-view.tsx` — table-based line renderer, `#L{n}` hash support confirmed
- `src/app/api/github/blob/route.ts` — response shape `{ content (utf-8), sha, size, downloadUrl, htmlUrl }` confirmed
- `node_modules/shiki/dist/themes.mjs` — `synthwave-84` bundled in installed Shiki 4.0.2 confirmed
- [Shiki Theme Colors guide](https://shiki.style/guide/theme-colors) — `colorReplacements` API for v4
- [Shiki Best Performance Practices](https://shiki.style/guide/best-performance) — singleton, `dispose()` requirement
- [GitHub REST API — Repository Contents](https://docs.github.com/en/rest/repos/contents) — 1 MB / 100 MB limits, `encoding: "none"` for large files
- [synthwave-84 theme JSON source](https://github.com/shikijs/textmate-grammars-themes/blob/main/packages/tm-themes/themes/synthwave-84.json) — background `#262335` verified

### Secondary (MEDIUM confidence)

- [Next.js App Router singleton issue #65350](https://github.com/vercel/next.js/issues/65350) — `globalThis` pattern for hot reload safety
- [Slidev Shiki hot-reload issue #1786](https://github.com/slidevjs/slidev/issues/1786) — real-world accumulation confirmation
- [Monaco editor bundle size discussion](https://github.com/react-monaco-editor/react-monaco-editor/issues/299) — 2 MB bundle size confirmation
- [GitHub Blog: Crafting a better, faster code view](https://github.blog/engineering/architecture-optimization/crafting-a-better-faster-code-view/) — GitHub's own viewer architecture rationale
- [GitHub Docs: Creating permanent links to code snippets](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/creating-a-permanent-link-to-a-code-snippet) — `#L{n}-L{m}` permalink format

---

*Research completed: 2026-03-22*
*Ready for roadmap: yes*
