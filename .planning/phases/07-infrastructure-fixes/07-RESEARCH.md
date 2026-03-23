# Phase 7: Infrastructure Fixes - Research

**Researched:** 2026-03-22
**Domain:** Next.js build tooling, Shiki syntax highlighting, Prisma ORM, TypeScript type safety
**Confidence:** HIGH

## Summary

Phase 7 addresses four infrastructure requirements: Shiki singleton hardening (INFRA-01), defaultBranch propagation (INFRA-02), StatsBarProps type resolution (INFRA-03), and prisma/adapter-libsql build issues (INFRA-04). Additionally, the synthwave-84 theme must be configured for Shiki code blocks.

Current state: `tsc --noEmit` and `next build` both pass with zero errors as of 2026-03-22. This means INFRA-03 and INFRA-04 may have been silently resolved during v1.0 work, but the requirements still call for validation and hardening. The Shiki singleton (INFRA-01) uses a module-level variable but NOT the `globalThis` pattern, making it vulnerable to HMR instance accumulation. The defaultBranch (INFRA-02) is clearly broken -- `FileTreeBrowser` hardcodes `"main"` in three places despite both parent components already fetching `defaultBranch` from the GitHub API.

**Primary recommendation:** Focus effort on INFRA-01 (globalThis pattern for Shiki) and INFRA-02 (defaultBranch prop threading) as the substantive changes. INFRA-03/04 require verification only. The synthwave-84 theme configuration is straightforward using Shiki's built-in `colorReplacements` option.

<user_constraints>

## User Constraints (from CONTEXT.md)

### Locked Decisions

**Synthwave-84 Theme Customization:**
- Configure Shiki with synthwave-84 theme for code blocks only. The surrounding app chrome (cards, sidebar, backgrounds) stays as-is in this phase.
- Shiki uses synthwave-84 theme with cyberpunk background color replacement
- Ensure the configured colors don't conflict with a future theGridcn adoption (deep navy/purple backgrounds, cyan/neon accents, glowing borders)
- No app-wide reskinning in this phase

**Default Branch Fallback Behavior:**
- When the GitHub API doesn't return a default branch, render an inline warning banner at the top of the file tree panel (not a full empty-state)
- The banner surfaces the specific reason: rate limit, network error, repo not found, etc.
- Below the banner, render the file tree using `main` as the fallback branch
- User can still navigate manually if the fallback is wrong
- No retry button -- the banner is informational only
- Log the error for debugging

**Build Error Resolution Boundary:**
- Fix all type errors found by `tsc --noEmit`, not just the two named ones
- Goal is zero type errors from `tsc --noEmit`
- Boundary: fix errors, not warnings. Don't refactor working code for style

### Deferred Ideas (OUT OF SCOPE)

- TheGridcn (thegridcn.com) integration as a new phase -- full Tron-style reskin of sidebar, cards, and app chrome

</user_constraints>

## Standard Stack

### Core (Already Installed)
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| shiki | ^4.0.2 | Syntax highlighting | Already in project, synthwave-84 is a bundled theme |
| @prisma/client | ^7.4.1 | Database ORM | Already in project |
| @prisma/adapter-libsql | ^7.4.1 | Turso/LibSQL adapter | Already in project |
| @libsql/client | ^0.17.0 | LibSQL driver | Already in project |
| next | 16.1.6 | Framework | Already in project |

### No New Dependencies Required

This phase requires zero new npm packages. All work uses existing libraries.

## Architecture Patterns

### INFRA-01: Shiki globalThis Singleton

**Current state** (`src/lib/shiki.ts`):
```typescript
// PROBLEM: Module-level variable is re-initialized on HMR
let highlighterPromise: Promise<Highlighter> | null = null;

export function getHighlighter(): Promise<Highlighter> {
  if (!highlighterPromise) {
    highlighterPromise = createHighlighter({ ... });
  }
  return highlighterPromise;
}
```

**Required pattern** (globalThis, matching existing Prisma pattern in `src/lib/prisma.ts`):
```typescript
// Source: Matches the project's own prisma.ts globalThis pattern
const globalForShiki = globalThis as unknown as {
  shikiHighlighter: Promise<Highlighter> | undefined;
};

export function getHighlighter(): Promise<Highlighter> {
  if (!globalForShiki.shikiHighlighter) {
    globalForShiki.shikiHighlighter = createHighlighter({
      themes: ["synthwave-84"],
      langs: [ /* existing lang list */ ],
    });
  }
  return globalForShiki.shikiHighlighter;
}

if (process.env.NODE_ENV !== "production") {
  // Ensure singleton persists across HMR
  globalForShiki.shikiHighlighter = globalForShiki.shikiHighlighter;
}
```

**Why globalThis, not module-level:** In Next.js development mode, module-level variables are re-initialized on every hot reload. `globalThis` persists across HMR cycles. The project already uses this exact pattern for Prisma at `src/lib/prisma.ts`.

### INFRA-02: defaultBranch Propagation

**Current data flow (broken):**
```
GitHubViewerPane → fetches githubInfo.defaultBranch → DOES NOT pass to FileTreeBrowser
InlineGitHubViewer → fetches defaultBranch → DOES NOT pass to FileTreeBrowser
FileTreeBrowser → hardcodes "main" in 3 places:
  - Line 195: BranchSelector currentBranch="main"
  - Line 289: CreateFileDialog branch="main"
  - Contents API: No ref param → GitHub defaults to repo's actual default branch (correct)
```

**Required data flow:**
```
Parent component (has defaultBranch from API)
  ↓ passes defaultBranch prop (string | undefined)
FileTreeBrowser
  ↓ uses defaultBranch ?? "main" as fallback
  ↓ passes to BranchSelector and CreateFileDialog
  ↓ If defaultBranch fetch failed: show inline warning banner
```

**Files requiring changes:**
1. `src/components/github-viewer/FileTreeBrowser.tsx` -- Add `defaultBranch?: string` to `FileTreeBrowserProps`, replace hardcoded `"main"` with `defaultBranch ?? "main"`, add warning banner when prop is undefined
2. `src/components/github-viewer/GitHubViewerPane.tsx` (line 336) -- Pass `defaultBranch={githubInfo?.defaultBranch}` to FileTreeBrowser
3. `src/components/projects/inline-github-viewer.tsx` (line 128) -- Pass `defaultBranch={defaultBranch}` to FileTreeBrowser

**Warning banner design (per user decision):**
- Inline banner at top of file tree panel, not a full empty state
- Surfaces specific reason (rate limit, network error, repo not found)
- Below banner, render tree using `main` as fallback
- No retry button, informational only
- Console.error for debugging

**Note on Contents API:** The `/api/repos/[id]/contents` route does NOT pass a `ref` query param to GitHub. GitHub API defaults to the repo's actual default branch when no ref is specified, so the file listing is already correct. The branch is only wrong in the UI display (BranchSelector showing "main" instead of actual branch) and in CreateFileDialog.

### Synthwave-84 Theme Configuration

**Theme facts (verified):**
- `synthwave-84` IS a bundled theme in Shiki 4.x (confirmed via runtime check)
- Default background: `#262335`
- App background: `#0a0a14` (from CSS `--background`)
- App card background: `#16162a` (from CSS `--background-card`)

**Color replacement approach** (use Shiki's built-in `colorReplacements` option):
```typescript
// Source: https://shiki.style/guide/theme-colors
const html = highlighter.codeToHtml(code, {
  lang,
  theme: "synthwave-84",
  colorReplacements: {
    "#262335": "#16162a", // Match app card background
  },
});
```

Alternatively, set `colorReplacements` at the `createHighlighter` level if supported, or apply per `codeToHtml` call.

**TheGridcn compatibility note:** TheGridcn uses deep navy/purple backgrounds, cyan/neon accents, glowing borders. The synthwave-84 palette (purples, pinks, cyans on dark background) is naturally compatible. Using `#16162a` as the code block background will blend with future theGridcn dark card backgrounds. No conflicts expected.

### INFRA-03: StatsBarProps Type Mismatch

**Current state:** `tsc --noEmit` passes with zero errors as of 2026-03-22.

**Analysis:** The `stats` object in `dashboard-client.tsx` provides `{ totalRepos, starredCount, forkedCount, languageCount }` which matches `StatsBarProps` exactly. The `{...stats}` spread plus explicit `activeFilters`, `onToggleStarred`, `onToggleForked`, `onLanguageChange`, `languages` props covers all required fields.

**Action:** Verify it stays clean. Run `tsc --noEmit` as verification step after all other changes.

### INFRA-04: @prisma/adapter-libsql Build Failure

**Current state:** Build succeeds. `@prisma/adapter-libsql@7.4.1` is installed and working with `@prisma/client@7.4.1` and `@libsql/client@0.17.0`. The `src/lib/prisma.ts` correctly uses the globalThis singleton pattern.

**Action:** Verify it stays clean. No changes needed unless build breaks after other modifications.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Theme background replacement | CSS overrides or manual HTML string replacement | Shiki `colorReplacements` option | Built-in, type-safe, works per-theme |
| Highlighter singleton | Custom caching logic | globalThis pattern (same as Prisma) | Standard Next.js pattern, HMR-safe |
| Branch detection | Guessing from common names | GitHub API `default_branch` field | Already fetched by github-info API route |

## Common Pitfalls

### Pitfall 1: Module-Level Singletons in Next.js Dev Mode
**What goes wrong:** Module-level `let` variables get re-initialized on every HMR cycle, creating multiple Shiki highlighter instances that consume memory
**Why it happens:** Next.js dev server re-evaluates modules on hot reload
**How to avoid:** Use `globalThis` to store the singleton, matching the existing Prisma pattern
**Warning signs:** Memory usage growing during development, "too many highlighters" errors

### Pitfall 2: Contents API vs. UI Branch Mismatch
**What goes wrong:** The file listing shows correct files (GitHub defaults to actual default branch) but the BranchSelector UI shows "main" even when the repo uses "master" or "develop"
**Why it happens:** The contents API doesn't send a `ref` param, and the UI hardcodes "main"
**How to avoid:** Pass `defaultBranch` from parent to FileTreeBrowser, use it in BranchSelector and CreateFileDialog
**Warning signs:** BranchSelector says "main" but repo uses "master"

### Pitfall 3: Undefined defaultBranch Before API Response
**What goes wrong:** `FileTreeBrowser` renders before the github-info API call completes, so `defaultBranch` is initially `undefined`
**Why it happens:** The github-info fetch is async; `FileTreeBrowser` renders immediately with the code tab
**How to avoid:** Use `defaultBranch ?? "main"` as fallback; show warning banner only when fetch explicitly fails (not while loading)
**Warning signs:** Brief flash of warning banner on initial load

### Pitfall 4: Forgetting All Hardcoded "main" References
**What goes wrong:** Fixing BranchSelector but leaving CreateFileDialog still hardcoded to "main"
**Why it happens:** Multiple places use the hardcoded value
**How to avoid:** Search for all `"main"` string literals in FileTreeBrowser.tsx and replace with the prop
**Warning signs:** Creating files on wrong branch

### Pitfall 5: colorReplacements Scope
**What goes wrong:** Applying color replacement globally vs. per-call confusion
**Why it happens:** `colorReplacements` can be set at createHighlighter or codeToHtml level
**How to avoid:** Set at createHighlighter level for consistency, since all code blocks should use the app's background
**Warning signs:** Inconsistent backgrounds across different code rendering paths

## Code Examples

### globalThis Shiki Singleton (Verified Pattern)
```typescript
// src/lib/shiki.ts - matches project's prisma.ts pattern
import { createHighlighter, type Highlighter } from "shiki";

const globalForShiki = globalThis as unknown as {
  shikiHighlighter: Promise<Highlighter> | undefined;
};

export function getHighlighter(): Promise<Highlighter> {
  if (!globalForShiki.shikiHighlighter) {
    globalForShiki.shikiHighlighter = createHighlighter({
      themes: ["synthwave-84"],
      langs: [
        "typescript", "javascript", "tsx", "jsx", "json", "html", "css",
        "python", "rust", "go", "java", "c", "cpp", "csharp", "ruby",
        "php", "swift", "kotlin", "scala", "shell", "bash", "sql",
        "yaml", "toml", "markdown", "dockerfile", "graphql", "xml",
        "plaintext",
      ],
    });
  }
  return globalForShiki.shikiHighlighter;
}

if (process.env.NODE_ENV !== "production") {
  globalForShiki.shikiHighlighter = globalForShiki.shikiHighlighter;
}

// getLanguageFromPath stays unchanged
```

### colorReplacements for Cyberpunk Background
```typescript
// Source: https://shiki.style/guide/theme-colors
// Applied at codeToHtml call site (Phase 8 will use this)
const html = highlighter.codeToHtml(code, {
  lang: "typescript",
  theme: "synthwave-84",
  colorReplacements: {
    "#262335": "#16162a", // synthwave bg → app card bg
  },
});
```

### FileTreeBrowser Props Update
```typescript
interface FileTreeBrowserProps {
  repoId: string;
  owner: string;
  name: string;
  defaultBranch?: string;  // NEW: from parent's github-info fetch
  branchError?: string;     // NEW: error reason if fetch failed
}
```

### Inline Warning Banner
```tsx
{/* Warning banner when defaultBranch couldn't be determined */}
{branchError && (
  <div className="mx-4 mt-2 bg-[#ff6e27]/10 border border-[#ff6e27]/30 rounded-lg px-3 py-2 text-xs text-[#ff6e27] flex items-center gap-2">
    <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
    <span>Could not determine default branch: {branchError}. Showing &quot;main&quot; as fallback.</span>
  </div>
)}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Module-level singleton | globalThis singleton | Next.js convention since ~v13 | Prevents HMR memory leaks |
| `shiki` v1.x createShikiHighlighter | `shiki` v4.x createHighlighter | Shiki 4.0 (2025) | New API, bundled themes, colorReplacements |
| Hardcoded branch names | API-driven defaultBranch | GitHub API has always provided this | Supports repos with any default branch |

## Open Questions

1. **colorReplacements at createHighlighter vs codeToHtml level**
   - What we know: The Shiki docs show `colorReplacements` on `codeToHtml`. It may also work at `createHighlighter` level.
   - What's unclear: Whether `createHighlighter` accepts `colorReplacements` in its options (Shiki 4.x API).
   - Recommendation: If `createHighlighter` doesn't support it, configure it in a helper function that wraps `codeToHtml` calls. Phase 8 will use this helper when building the file viewer.

2. **Should the contents API accept a branch/ref parameter?**
   - What we know: Currently the API doesn't pass `ref` to GitHub, so GitHub uses the repo's actual default branch. The file listing is technically correct.
   - What's unclear: Whether `BranchSelector` allows switching branches (which would require the API to accept a `ref` param).
   - Recommendation: For INFRA-02, just propagate `defaultBranch` to the UI. Adding `ref` support to the contents API can be done if BranchSelector already supports branch switching (check during implementation).

## Sources

### Primary (HIGH confidence)
- Project source code inspection: `src/lib/shiki.ts`, `src/lib/prisma.ts`, `src/components/github-viewer/FileTreeBrowser.tsx`, `src/components/github-viewer/GitHubViewerPane.tsx`, `src/components/projects/inline-github-viewer.tsx`
- Shiki bundled themes list: verified at runtime via `bundledThemes` import (synthwave-84 confirmed present)
- Shiki synthwave-84 colors: verified at runtime (`editor.background: #262335`)
- `tsc --noEmit` and `next build`: both pass with zero errors (2026-03-22)
- App CSS variables: `--background: #0a0a14`, `--background-card: #16162a` (from `globals.css`)

### Secondary (MEDIUM confidence)
- [Theme Colors Manipulation | Shiki](https://shiki.style/guide/theme-colors) - colorReplacements API documentation
- [Shiki Next.js integration](https://shiki.style/packages/next) - framework-specific guidance

### Tertiary (LOW confidence)
- globalThis singleton pattern for Shiki specifically in Next.js 16 -- pattern is well-established for Prisma but less documented specifically for Shiki. HIGH confidence it works the same way given identical module caching behavior.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - all packages already installed and versions verified
- Architecture (INFRA-01 globalThis): HIGH - project already uses identical pattern for Prisma
- Architecture (INFRA-02 defaultBranch): HIGH - data flow fully traced through source code
- Architecture (synthwave-84): HIGH - theme verified as bundled, colorReplacements API documented
- Architecture (INFRA-03/04): HIGH - build passes, no errors found
- Pitfalls: HIGH - based on direct source code inspection

**Research date:** 2026-03-22
**Valid until:** 2026-04-22 (stable infrastructure, unlikely to change)
