# Phase 8: In-Pane File Viewer - Research

**Researched:** 2026-03-22
**Domain:** Client-side file content rendering with Shiki syntax highlighting inside existing pane components
**Confidence:** HIGH

## Summary

Phase 8 replaces the current `window.open` to GitHub behavior when clicking files in `FileTreeBrowser` with an in-pane file content viewer. The architecture is well-defined in `.planning/research/ARCHITECTURE.md` and all infrastructure dependencies from Phase 7 (Shiki singleton, `getHighlighter()`, `SHIKI_THEME`, `SHIKI_COLOR_REPLACEMENTS`) are in place.

The existing codebase provides strong foundations: `/api/github/blob` already decodes base64 and returns file content as UTF-8, `getLanguageFromPath()` maps extensions to Shiki language IDs, and the `CodeView` component renders pre-highlighted HTML with line numbers. The main work is: (1) adding `onFileSelect` callback threading through FileTreeBrowser, (2) creating `FileContentPanel` with breadcrumbs/header/code display, (3) enhancing `useFileContent` hook to include client-side Shiki highlighting, and (4) wiring `selectedFile` state into both `GitHubViewerPane` and `InlineGitHubViewer`.

**Primary recommendation:** Follow the architecture doc's callback-prop-threading pattern. Reuse existing `CodeView`, `getHighlighter()`, and `/api/github/blob` API. Build `FileContentPanel` as a new component in `github-viewer/` that orchestrates the file header, breadcrumbs, code view, image preview, binary placeholder, and truncation banner.

<user_constraints>

## User Constraints (from CONTEXT.md)

### Locked Decisions

#### File content layout
- Subtle gutter line numbers (dimmed/muted) in a narrow left column with a separator
- Filename header bar above the code area showing: filename, language badge, file size
- Code area fills remaining vertical space below the header
- Horizontal scroll for long lines (no word wrap) -- preserves code formatting
- Copy-to-clipboard button in the filename header bar -- copies entire file content

#### Navigation & breadcrumbs
- Clickable breadcrumb segments: each path part (e.g. `src / components / ui / button.tsx`) is independently clickable
- Clicking a breadcrumb segment navigates back to that directory with the folder expanded in the tree
- GitHub icon/link always visible in the filename header bar -- opens the file on GitHub
- Brief fade transition when switching between files -- subtle visual indicator of content change

#### Binary & image handling
- Image files render centered on the dark cyberpunk background with dimensions displayed below
- SVG files render as images (not as code)
- Non-image binary files show a type icon placeholder, filename, size, and "View on GitHub" link
- Binary message: "Binary file -- cannot be displayed as text."

#### Truncation & large files
- 2000-line limit with inline banner at the cutoff point: "Showing 2,000 of X lines" with "View full file on GitHub" link
- Skeleton line placeholders as loading state while fetching file content
- Inline error message with "View on GitHub" fallback link on API failure
- Cache fetched file content in memory per session -- re-clicking the same file is instant

### Claude's Discretion
- Which image formats get inline preview (browser-native set)
- Exact skeleton animation design
- Error message wording and styling
- Cache eviction strategy (if needed)
- Fade transition timing and easing

### Deferred Ideas (OUT OF SCOPE)
None -- discussion stayed within phase scope

</user_constraints>

## Standard Stack

### Core (already installed, no new dependencies)

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| shiki | 4.0.2 | Syntax highlighting (client-side via singleton) | Already used for viewer route; Phase 7 hardened singleton |
| @tanstack/react-query | 5.91.3 | Data fetching with caching for file content | Already used by existing `useFileContent` hook |
| lucide-react | 0.575.0 | Icons for file types, copy, GitHub link, back nav | Already used throughout app |
| next | 16.1.6 | Framework (App Router, API routes) | Core framework |

### Supporting (already installed)

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| zustand | 5.0.12 | NOT needed for this phase -- selectedFile is local state | Only if cross-pane state sharing emerges (unlikely) |

### No New Dependencies Required

All required libraries are already installed. The phase is purely additive UI components and hook enhancements.

## Architecture Patterns

### Recommended Project Structure

```
src/
├── components/
│   └── github-viewer/
│       ├── FileTreeBrowser.tsx        # MODIFY: add onFileSelect prop, remove window.open
│       ├── FileContentPanel.tsx       # NEW: in-pane file viewer orchestrator
│       ├── GitHubViewerPane.tsx       # MODIFY: add selectedFile state, wire code tab
│       └── ... (other tabs unchanged)
├── components/
│   └── projects/
│       └── inline-github-viewer.tsx   # MODIFY: same selectedFile pattern as GitHubViewerPane
└── hooks/
    └── use-file-content.ts            # MODIFY: enhance with Shiki highlighting
```

### Pattern 1: Callback Prop Threading (onFileSelect)

**What:** FileTreeBrowser receives an `onFileSelect?: (path: string) => void` prop. When defined, file clicks call it instead of `window.open`. When undefined, navigate to the (viewer) route as fallback.

**When to use:** When the tree browser is embedded inside a parent that controls the viewport.

**Critical detail from architecture doc:** The `FileItem` interface does NOT include `sha`, and the `/api/repos/[id]/contents` directory listing response doesn't return it either. Pass only `path` from `onFileSelect`; the `sha` is returned by the blob API when the file is fetched and is only needed for edit operations (out of scope for this phase).

**Example:**
```typescript
// FileTreeBrowser.tsx — modified FileRow.handleClick
const handleClick = () => {
  if (isDir) {
    onToggleDir(item.path);
  } else if (onFileSelect) {
    onFileSelect(item.path);
  } else {
    // Fallback: navigate to (viewer) route group
    window.open(`https://github.com/${owner}/${repoName}/blob/HEAD/${item.path}`, "_blank");
  }
};
```

### Pattern 2: Panel-Level File Content State

**What:** `GitHubViewerPane` and `InlineGitHubViewer` each hold `selectedFile: { path: string } | null` in local `useState`. When non-null, Code tab renders `FileContentPanel` instead of `FileTreeBrowser`.

**Why local, not Zustand:** File selection is ephemeral to the pane lifecycle. Lifting to global store would cause stale selections to persist when pane reopens for a different repo.

**Example:**
```typescript
// Inside GitHubViewerPane.tsx
const [selectedFile, setSelectedFile] = useState<{ path: string } | null>(null);

// Reset when repo changes
useEffect(() => { setSelectedFile(null); }, [repo.id]);

// Code tab:
activeTab === "code" ? (
  selectedFile ? (
    <FileContentPanel
      owner={repo.owner}
      name={repo.name}
      branch={githubInfo?.defaultBranch ?? "main"}
      filePath={selectedFile.path}
      onBack={() => setSelectedFile(null)}
      onNavigateToDir={(dirPath) => { setSelectedFile(null); /* expand dir in tree */ }}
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

### Pattern 3: Client-Side Shiki in useFileContent Hook

**What:** The enhanced `useFileContent` hook fetches file content via `/api/github/blob`, then runs `getHighlighter().codeToHtml()` client-side using the Phase 7 singleton.

**Why client-side:** The pane components are `"use client"`. There is no SSR boundary. The blob page in `(viewer)` route group does SSR highlighting; pane context does client-side. The v1.1 roadmap explicitly chose this approach.

**Key implementation detail:** The `/api/github/blob` route already decodes base64 to UTF-8 on the server. The hook receives plain text `content` -- no base64 decoding needed client-side. The hook must use `SHIKI_THEME` and `SHIKI_COLOR_REPLACEMENTS` constants from `src/lib/shiki.ts` for theme consistency.

### Pattern 4: Breadcrumb-to-Directory Navigation

**What:** Clicking a breadcrumb segment in FileContentPanel should: (1) clear `selectedFile` to return to tree view, (2) set the FileTreeBrowser's `currentPath` to the clicked directory, (3) expand the directory in the tree.

**Challenge:** FileTreeBrowser manages its own `currentPath` and `expandedDirs` state internally. To navigate back to a specific directory, the parent needs to either: (a) lift the path state, (b) pass an `initialPath` prop, or (c) use a callback that triggers tree navigation.

**Recommendation:** Add an `initialPath?: string` prop to FileTreeBrowser. When it changes, FileTreeBrowser calls `setCurrentPath(initialPath)`. The parent sets this when breadcrumb navigation occurs. This is the least invasive approach.

### Anti-Patterns to Avoid

- **Duplicating Shiki initialization:** Do NOT create a second highlighter instance. Always use `getHighlighter()` from `src/lib/shiki.ts`.
- **Running Shiki on the server for pane content:** The pane is `"use client"` -- server-side highlighting would require a separate API route. Stay client-side per roadmap decision.
- **Global selectedFile state:** Do NOT use Zustand for file selection. Each pane manages its own lifecycle.
- **Modifying the (viewer) route group:** Phase 8 does NOT touch `src/app/(viewer)/` or `src/components/viewer/blob-content.tsx`. Those are the full-page editor with Monaco. `FileContentPanel` is read-only Shiki only.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Syntax highlighting | Custom token parser | `shiki` via `getHighlighter()` singleton | 200+ languages, WASM TextMate engine, theme support |
| Line number rendering | Manual numbering | Adapt existing `CodeView` pattern (table-based gutter) | Already handles highlighting, click-to-select |
| File content fetching | Direct GitHub API calls | `/api/github/blob` route + `useFileContent` hook | Auth, error handling, base64 decoding already done |
| Copy to clipboard | Manual textarea hack | `navigator.clipboard.writeText()` | Browser-native, async, widely supported |
| Binary file detection | MIME type parsing | Check for `null` content in blob API response | GitHub API returns `null` content for binary files |
| Image format detection | MIME sniffing | Extension check (set of browser-native formats) | Same pattern used in blob page `IMAGE_EXTENSIONS` set |
| File icon mapping | Custom icon system | Existing `fileIconMap` in FileTreeBrowser | Already maps 30+ extensions to lucide icons + colors |

**Key insight:** Nearly every sub-problem has an existing solution in the codebase. The phase is about composition, not invention.

## Common Pitfalls

### Pitfall 1: Five Call Sites for FileTreeBrowser Props
**What goes wrong:** Adding `onFileSelect` to FileTreeBrowser requires updating all call sites. Missing one causes TypeScript errors or stale behavior.
**Why it happens:** FileTreeBrowser is used in both `GitHubViewerPane` (line 355) and `InlineGitHubViewer` (line 145). The architecture doc warns about this.
**How to avoid:** Make `onFileSelect` optional (`onFileSelect?: (path: string) => void`). Run `tsc --noEmit` after every prop change. Current call sites: (1) GitHubViewerPane.tsx, (2) inline-github-viewer.tsx. Only two actual call sites in non-tmp files.
**Warning signs:** TypeScript errors after adding the prop, or files still opening GitHub in new tabs.

### Pitfall 2: Shiki WASM Cold Start in Client Component
**What goes wrong:** First file click shows a blank/loading state for 200-400ms while Shiki WASM initializes.
**Why it happens:** Client-side `createHighlighter()` downloads and compiles WASM on first call.
**How to avoid:** The skeleton loading state covers this naturally. The singleton caches the promise, so subsequent highlights are near-instant. Could optionally pre-warm by calling `getHighlighter()` on component mount.
**Warning signs:** Flash of unstyled content on first file view.

### Pitfall 3: Shiki Language Not Loaded
**What goes wrong:** `codeToHtml()` throws if the language isn't in the loaded set.
**Why it happens:** The singleton loads a fixed set of ~28 languages. Files with extensions not in `getLanguageFromPath()` map return `"plaintext"` which is safe. But if a language IS mapped but not loaded, it throws.
**How to avoid:** The current `shiki.ts` loads the same languages that `getLanguageFromPath` maps to -- they are in sync. Add a try/catch with `"plaintext"` fallback (same pattern as blob page SSR at lines 141-153).
**Warning signs:** Error state shown for common file types.

### Pitfall 4: Large File Content Causing Browser Jank
**What goes wrong:** Files with thousands of lines cause slow rendering when inserted as `dangerouslySetInnerHTML`.
**Why it happens:** Shiki generates one `<span>` per token. A 2000-line file can have 50,000+ DOM nodes.
**How to avoid:** The 2000-line truncation limit is the primary mitigation. Apply truncation BEFORE running Shiki -- split content by newlines, take first 2000, join, then highlight. Do NOT highlight the full file and then truncate the HTML.
**Warning signs:** UI freezes when opening large files.

### Pitfall 5: Memory Leak from Cached Content
**What goes wrong:** Session-level caching of file content accumulates memory as users browse many files.
**Why it happens:** `@tanstack/react-query` with a long `staleTime` keeps responses in memory.
**How to avoid:** React Query already handles garbage collection for unmounted queries after `gcTime` (default 5 minutes). The existing `useFileContent` sets `staleTime: 10 * 60 * 1000` (10 minutes). This is reasonable -- no custom cache eviction needed for the first pass. Monitor memory if users report issues.
**Warning signs:** Browser tab memory steadily climbing during extended sessions.

### Pitfall 6: Breadcrumb Navigation Loses Tree State
**What goes wrong:** User clicks breadcrumb to go back to a directory, but tree has collapsed to root.
**Why it happens:** `selectedFile` being set to null remounts FileTreeBrowser with default empty path.
**How to avoid:** Pass `initialPath` prop to FileTreeBrowser so it opens at the correct directory. Or lift `currentPath` to the parent component so it persists across file selections.
**Warning signs:** User has to re-navigate the tree after viewing a deeply nested file.

### Pitfall 7: SVG Rendered as Code Instead of Image
**What goes wrong:** SVG files display highlighted XML code instead of the rendered image.
**Why it happens:** `getLanguageFromPath` maps `.svg` to `"xml"` for Shiki highlighting. The content panel needs to check for SVG before highlighting.
**How to avoid:** Check image extensions (including SVG) BEFORE attempting Shiki highlight. Route SVGs to the image preview path.
**Warning signs:** SVG files show XML tags instead of rendered graphics.

## Code Examples

### Enhanced useFileContent Hook (recommended implementation)

```typescript
// src/hooks/use-file-content.ts
"use client";
import { useQuery } from "@tanstack/react-query";
import { getHighlighter, getLanguageFromPath, SHIKI_THEME, SHIKI_COLOR_REPLACEMENTS } from "@/lib/shiki";

// Image extensions that get inline preview (browser-native set)
const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "gif", "svg", "webp", "ico", "bmp", "avif"]);
const MAX_LINES = 2000;

export interface FileContentData {
  type: "text" | "image" | "binary";
  name: string;
  path: string;
  size: number;
  content: string | null;
  highlightedHtml: string | null;
  language: string;
  lineCount: number;
  truncated: boolean;
  totalLineCount: number;
  downloadUrl: string | null;
  htmlUrl: string | null;
}

function isImageFile(path: string): boolean {
  const ext = path.split(".").pop()?.toLowerCase() || "";
  return IMAGE_EXTENSIONS.has(ext);
}

export function useFileContent(owner: string, repo: string, path: string, ref?: string) {
  return useQuery<FileContentData>({
    queryKey: ["file-content", owner, repo, path, ref],
    queryFn: async (): Promise<FileContentData> => {
      const params = new URLSearchParams({ owner, repo, path });
      if (ref) params.set("ref", ref);

      const res = await fetch(`/api/github/blob?${params}`);
      if (!res.ok) throw new Error(`Failed to fetch file (${res.status})`);
      const data = await res.json();

      // Image files
      if (isImageFile(path)) {
        return {
          type: "image", name: data.name, path: data.path, size: data.size,
          content: null, highlightedHtml: null, language: "image",
          lineCount: 0, truncated: false, totalLineCount: 0,
          downloadUrl: data.downloadUrl, htmlUrl: data.htmlUrl,
        };
      }

      // Binary files (no content from API)
      if (!data.content) {
        return {
          type: "binary", name: data.name, path: data.path, size: data.size,
          content: null, highlightedHtml: null, language: "binary",
          lineCount: 0, truncated: false, totalLineCount: 0,
          downloadUrl: data.downloadUrl, htmlUrl: data.htmlUrl,
        };
      }

      // Text files -- truncate BEFORE highlighting
      const allLines = data.content.split("\n");
      const totalLineCount = allLines.length;
      const truncated = totalLineCount > MAX_LINES;
      const displayContent = truncated
        ? allLines.slice(0, MAX_LINES).join("\n")
        : data.content;

      const language = getLanguageFromPath(path);
      let highlightedHtml: string;
      try {
        const highlighter = await getHighlighter();
        highlightedHtml = highlighter.codeToHtml(displayContent, {
          lang: language,
          theme: SHIKI_THEME,
          colorReplacements: SHIKI_COLOR_REPLACEMENTS,
        });
      } catch {
        try {
          const highlighter = await getHighlighter();
          highlightedHtml = highlighter.codeToHtml(displayContent, {
            lang: "plaintext",
            theme: SHIKI_THEME,
            colorReplacements: SHIKI_COLOR_REPLACEMENTS,
          });
        } catch {
          highlightedHtml = `<pre><code>${displayContent.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</code></pre>`;
        }
      }

      return {
        type: "text", name: data.name, path: data.path, size: data.size,
        content: displayContent, highlightedHtml, language,
        lineCount: Math.min(totalLineCount, MAX_LINES),
        truncated, totalLineCount,
        downloadUrl: data.downloadUrl, htmlUrl: data.htmlUrl,
      };
    },
    staleTime: 10 * 60 * 1000,  // 10 minutes -- session cache
  });
}
```

### FileContentPanel Component (structure sketch)

```typescript
// src/components/github-viewer/FileContentPanel.tsx
interface FileContentPanelProps {
  owner: string;
  name: string;
  branch: string;
  filePath: string;
  onBack: () => void;
  onNavigateToDir?: (dirPath: string) => void;
}

// Renders:
// 1. Breadcrumb bar with clickable path segments + GitHub link + copy button
// 2. File header: filename, language badge, size
// 3. Content area: one of:
//    a. CodeView (highlighted HTML with line numbers) for text files
//    b. Image preview (centered, with dimensions) for image files
//    c. Binary placeholder (icon, size, "View on GitHub") for binary files
// 4. Truncation banner (inline, after last line) if file > 2000 lines
// 5. Error state with "View on GitHub" fallback
// 6. Skeleton loading state while fetching
```

### Copy to Clipboard

```typescript
async function handleCopy(content: string) {
  try {
    await navigator.clipboard.writeText(content);
    // Show brief "Copied!" indicator
  } catch {
    // Fallback: already wide browser support, but handle gracefully
  }
}
```

### Image Preview with Dimensions

```typescript
// Use onLoad to get natural dimensions
function ImagePreview({ url, name }: { url: string; name: string }) {
  const [dimensions, setDimensions] = useState<{ w: number; h: number } | null>(null);

  return (
    <div className="flex flex-col items-center gap-3 p-8 bg-[#0d0d1a]">
      <img
        src={url}
        alt={name}
        className="max-w-full max-h-[500px] object-contain"
        onLoad={(e) => {
          const img = e.currentTarget;
          setDimensions({ w: img.naturalWidth, h: img.naturalHeight });
        }}
      />
      {dimensions && (
        <span className="text-xs text-[#8888aa]">
          {dimensions.w} x {dimensions.h}
        </span>
      )}
    </div>
  );
}
```

### Fade Transition Between Files

```typescript
// CSS transition on content area
// Use a key prop to trigger remount with animation
<div
  key={filePath}
  className="animate-fade-in"
  style={{ animation: "fadeIn 150ms ease-out" }}
>
  {/* content */}
</div>

// In global CSS or tailwind:
// @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Shiki v1 `getHighlighter` | Shiki v4 `createHighlighter` (same API name) | Shiki 1.0+ | Both names work in v4; project uses `createHighlighter` |
| Server-only Shiki | Client + Server Shiki | Shiki 1.0+ | WASM engine works in browser; no special bundle needed |
| GitHub API v3 raw content | Octokit `repos.getContent` | Stable | Returns base64; blob route decodes to UTF-8 |

**Important version note:** Shiki v4.0.2 is installed. The `codeToHtml` API is stable. The `createHighlighter` function returns a promise that resolves to a `Highlighter` with `codeToHtml(code, { lang, theme, colorReplacements })`. This is the same API used in the existing blob page (server-side) and will work identically client-side.

## Existing Code Inventory

### Components to MODIFY

| Component | File | What Changes |
|-----------|------|-------------|
| `FileTreeBrowser` | `src/components/github-viewer/FileTreeBrowser.tsx` | Add `onFileSelect?: (path: string) => void` to props; modify `FileRow.handleClick`; add `initialPath?: string` prop |
| `GitHubViewerPane` | `src/components/github-viewer/GitHubViewerPane.tsx` | Add `selectedFile` state; wire Code tab to show FileContentPanel or FileTreeBrowser |
| `InlineGitHubViewer` | `src/components/projects/inline-github-viewer.tsx` | Same `selectedFile` pattern as GitHubViewerPane |
| `useFileContent` | `src/hooks/use-file-content.ts` | Enhance with Shiki highlighting, truncation, type detection |

### Components to CREATE

| Component | File | Purpose |
|-----------|------|---------|
| `FileContentPanel` | `src/components/github-viewer/FileContentPanel.tsx` | Orchestrates file viewer: header, breadcrumbs, content, error, loading |

### Components to REUSE (no modification)

| Component | File | How Used |
|-----------|------|----------|
| `CodeView` | `src/components/viewer/code-view.tsx` | Renders pre-highlighted HTML with line numbers (table-based gutter) |
| `getHighlighter` | `src/lib/shiki.ts` | Singleton highlighter instance |
| `getLanguageFromPath` | `src/lib/shiki.ts` | Extension-to-language mapping |
| `/api/github/blob` | `src/app/api/github/blob/route.ts` | Fetches + decodes file content |
| `fileIconMap` / `getFileIcon` | `src/components/github-viewer/FileTreeBrowser.tsx` | Extract and share for use in FileContentPanel header |
| `formatFileSize` | `src/components/github-viewer/FileTreeBrowser.tsx` | Extract and share for header display |

### Utility Functions to Extract

The `fileIconMap`, `getFileIcon`, and `formatFileSize` functions in `FileTreeBrowser.tsx` should be extracted to a shared utility (e.g., `src/lib/file-utils.ts`) since `FileContentPanel` needs them too. Alternatively, export them from FileTreeBrowser.

## Open Questions

1. **Breadcrumb navigation to expanded directory**
   - What we know: User wants clicking a breadcrumb to navigate back to that directory with the folder expanded in the tree.
   - What's unclear: FileTreeBrowser manages its own `currentPath` and `expandedDirs` state internally. Navigating to a deeply nested path requires both setting `currentPath` to the parent directory AND expanding all ancestor directories.
   - Recommendation: Add `initialPath?: string` prop. When `initialPath` changes, FileTreeBrowser sets `currentPath` to the parent of that path and fetches/expands the necessary directories. Keep it simple for the first pass -- just navigate to the directory containing the file.

2. **CodeView component reuse vs. new component**
   - What we know: `CodeView` in `src/components/viewer/code-view.tsx` has URL hash-based line highlighting (`#L10-L20`), which makes sense for the full-page viewer but may not be needed in the pane context.
   - What's unclear: Should FileContentPanel reuse CodeView directly or create a simpler line-number renderer?
   - Recommendation: Reuse CodeView. The hash-based highlighting is harmless in pane context (it just won't trigger). The line number styling and HTML parsing logic is non-trivial and already correct.

3. **getHighlighter() imported in client component**
   - What we know: `src/lib/shiki.ts` has a `process.env.NODE_ENV` check at the bottom that pre-warms the singleton in dev. The `globalForShiki` pattern uses `globalThis`.
   - What's unclear: The existing shiki.ts is primarily used in the SSR blob page. Need to verify it works when imported from a `"use client"` component in the browser.
   - Recommendation: `globalThis` works in both Node and browser. `createHighlighter` from Shiki v4 works client-side. The `process.env.NODE_ENV` check at the bottom only runs server-side (module initialization). Should work as-is, but test early.

## Sources

### Primary (HIGH confidence)
- `src/lib/shiki.ts` -- Singleton pattern, theme constants, language map (read directly)
- `src/components/github-viewer/FileTreeBrowser.tsx` -- Current file tree implementation, `window.open` on line 357 (read directly)
- `src/app/api/github/blob/route.ts` -- Blob API that decodes base64, returns `{ type, name, path, size, sha, content, downloadUrl, htmlUrl }` (read directly)
- `src/hooks/use-file-content.ts` -- Existing hook with React Query, `staleTime: 10min` (read directly)
- `src/components/viewer/code-view.tsx` -- Line number rendering pattern with table layout (read directly)
- `.planning/research/ARCHITECTURE.md` -- Full architecture spec for Phase 8 with patterns and data flow (read directly)
- Shiki v4.0.2 installed -- `createHighlighter`, `codeToHtml` API verified via Node.js inspection

### Secondary (MEDIUM confidence)
- `.planning/STATE.md` -- Prior decisions: client-side Shiki in useFileContent hook, FileContentPanel is read-only Shiki only
- `src/components/github-viewer/GitHubViewerPane.tsx` -- FileTreeBrowser call site at line 355, tab structure
- `src/components/projects/inline-github-viewer.tsx` -- FileTreeBrowser call site at line 145

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH -- all libraries already installed and used in the codebase
- Architecture: HIGH -- detailed architecture doc exists with patterns, data flow, and component responsibilities
- Pitfalls: HIGH -- based on direct code reading and understanding of Shiki behavior
- CodeView reuse: MEDIUM -- need to verify hash-based features don't interfere in pane context

**Research date:** 2026-03-22
**Valid until:** 2026-04-22 (stable -- no dependency changes expected)
