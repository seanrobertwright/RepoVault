# Code Browser Implementation Plan

> **For agentic workers:** REQUIRED: Use lril-superpowers:subagent-driven-development (if subagents available) or lril-superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a full repository code browsing experience with file tree navigation, syntax-highlighted file viewing, blame annotations, and integration with the existing GitHubViewerPane.

**Architecture:** Server-rendered pages in the `(viewer)` route group. File trees fetched via Git Trees API (single recursive call, cached 30min). Syntax highlighting via Shiki on the server (zero client JS for highlighting). File tree virtualized for large repos.

**Tech Stack:** Shiki (server-side highlighting), @tanstack/react-virtual (virtualized file tree), Octokit (GitHub API), TanStack Query (client-side caching)

**Spec:** `docs/superpowers/specs/2026-03-20-github-frontend-proxy-phase1-design.md` (Section 1)

**Depends on:** Core Platform plan (Sub-project 0) must be completed first.

---

## File Structure

### New Files

| File | Responsibility |
|------|---------------|
| `src/lib/shiki.ts` | Shiki highlighter singleton |
| `src/app/api/github/tree/route.ts` | API proxy for Git Trees (recursive) |
| `src/app/api/github/blob/route.ts` | API proxy for file content |
| `src/app/api/github/blame/route.ts` | API proxy for file commit history (blame data) |
| `src/app/(viewer)/[owner]/[repo]/tree/[[...path]]/page.tsx` | Directory browser page |
| `src/app/(viewer)/[owner]/[repo]/blob/[[...path]]/page.tsx` | File viewer page |
| `src/app/(viewer)/[owner]/[repo]/commits/page.tsx` | Commit history page |
| `src/app/(viewer)/[owner]/[repo]/branches/page.tsx` | Branch/tag list page |
| `src/components/viewer/file-tree.tsx` | Virtualized file tree sidebar |
| `src/components/viewer/file-tree-item.tsx` | Single file/directory row in tree |
| `src/components/viewer/code-view.tsx` | Syntax-highlighted code display with line numbers |
| `src/components/viewer/blame-gutter.tsx` | Blame annotations gutter |
| `src/components/viewer/file-header.tsx` | File metadata header bar |
| `src/components/viewer/branch-selector.tsx` | Branch/tag dropdown selector |
| `src/components/viewer/breadcrumbs.tsx` | Path breadcrumb navigation |
| `src/components/viewer/repo-header.tsx` | Repo header with stats and actions |
| `src/hooks/use-repo-tree.ts` | TanStack Query hook for file tree data |
| `src/hooks/use-file-content.ts` | TanStack Query hook for file content |

### Modified Files

| File | Changes |
|------|---------|
| `package.json` | Add shiki, @tanstack/react-virtual |
| `src/app/(viewer)/[owner]/[repo]/layout.tsx` | Replace shell with full repo header |
| `src/app/(viewer)/[owner]/[repo]/page.tsx` | Replace placeholder with README overview |
| `src/components/github-viewer/file-tree-browser.tsx` | Add "Open full view" link |

---

## Chunk 1: Dependencies and API Routes

### Task 1: Install Dependencies

**Files:**
- Modify: `package.json`

- [ ] **Step 1: Install shiki and react-virtual**

```bash
cd E:/Projects/tp1
npm install shiki @tanstack/react-virtual
```

- [ ] **Step 2: Verify build**

```bash
npm run build
```

- [ ] **Step 3: Commit**

```bash
git add package.json package-lock.json
git commit -m "chore: add shiki and @tanstack/react-virtual for code browser"
```

---

### Task 2: Create Shiki Highlighter Singleton

**Files:**
- Create: `src/lib/shiki.ts`

- [ ] **Step 1: Create the singleton**

```ts
// src/lib/shiki.ts
import { createHighlighter, type Highlighter } from "shiki";

let highlighterPromise: Promise<Highlighter> | null = null;

/**
 * Returns a shared Shiki highlighter instance.
 * Initialization is expensive (~100ms) so we do it once at module level.
 */
export function getHighlighter(): Promise<Highlighter> {
  if (!highlighterPromise) {
    highlighterPromise = createHighlighter({
      themes: ["github-dark"],
      langs: [
        "typescript", "javascript", "tsx", "jsx", "json", "html", "css",
        "python", "rust", "go", "java", "c", "cpp", "csharp", "ruby",
        "php", "swift", "kotlin", "scala", "shell", "bash", "sql",
        "yaml", "toml", "markdown", "dockerfile", "graphql", "xml",
        "plaintext",
      ],
    });
  }
  return highlighterPromise;
}

/**
 * Map file extensions to Shiki language IDs.
 */
export function getLanguageFromPath(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  const map: Record<string, string> = {
    ts: "typescript", tsx: "tsx", js: "javascript", jsx: "jsx",
    json: "json", html: "html", css: "css", py: "python",
    rs: "rust", go: "go", java: "java", c: "c", cpp: "cpp",
    cs: "csharp", rb: "ruby", php: "php", swift: "swift",
    kt: "kotlin", scala: "scala", sh: "shell", bash: "bash",
    sql: "sql", yml: "yaml", yaml: "yaml", toml: "toml",
    md: "markdown", dockerfile: "dockerfile", graphql: "graphql",
    xml: "xml", svg: "xml",
  };
  return map[ext] || "plaintext";
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
npx tsc --noEmit 2>&1 | grep "shiki" || echo "No errors"
```

- [ ] **Step 3: Commit**

```bash
git add src/lib/shiki.ts
git commit -m "feat: add Shiki highlighter singleton with language detection"
```

---

### Task 3: Create Tree API Route

**Files:**
- Create: `src/app/api/github/tree/route.ts`

- [ ] **Step 1: Create the route**

```ts
// src/app/api/github/tree/route.ts
import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  const sha = req.nextUrl.searchParams.get("sha") || "HEAD";

  if (!owner || !repo) {
    return NextResponse.json(
      { error: "owner and repo required" },
      { status: 400 }
    );
  }

  try {
    const { data } = await octokit.rest.git.getTree({
      owner,
      repo,
      tree_sha: sha,
      recursive: "1",
    });

    return NextResponse.json({
      sha: data.sha,
      tree: data.tree,
      truncated: data.truncated,
    });
  } catch (error: unknown) {
    const status = (error as { status?: number }).status;
    if (status === 404) {
      return NextResponse.json({ error: "Tree not found" }, { status: 404 });
    }
    throw error;
  }
});
```

- [ ] **Step 2: Commit**

```bash
git add src/app/api/github/tree/route.ts
git commit -m "feat: add /api/github/tree route for recursive file tree fetching"
```

---

### Task 4: Create Blob API Route

**Files:**
- Create: `src/app/api/github/blob/route.ts`

- [ ] **Step 1: Create the route**

```ts
// src/app/api/github/blob/route.ts
import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  const path = req.nextUrl.searchParams.get("path");
  const ref = req.nextUrl.searchParams.get("ref") || undefined;

  if (!owner || !repo || !path) {
    return NextResponse.json(
      { error: "owner, repo, and path required" },
      { status: 400 }
    );
  }

  try {
    const { data } = await octokit.rest.repos.getContent({
      owner,
      repo,
      path,
      ref,
    });

    // getContent returns an array for directories
    if (Array.isArray(data)) {
      return NextResponse.json({ type: "dir", entries: data });
    }

    if (data.type !== "file") {
      return NextResponse.json({ type: data.type, data });
    }

    // Decode base64 content for files under 1MB
    let content: string | null = null;
    if ("content" in data && data.content && data.encoding === "base64") {
      content = Buffer.from(data.content, "base64").toString("utf-8");
    }

    return NextResponse.json({
      type: "file",
      name: data.name,
      path: data.path,
      size: data.size,
      sha: data.sha,
      content,
      encoding: data.encoding,
      downloadUrl: data.download_url,
      htmlUrl: data.html_url,
    });
  } catch (error: unknown) {
    const status = (error as { status?: number }).status;
    if (status === 404) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }
    throw error;
  }
});
```

- [ ] **Step 2: Commit**

```bash
git add src/app/api/github/blob/route.ts
git commit -m "feat: add /api/github/blob route for file content fetching"
```

---

### Task 5: Create Blame API Route

**Files:**
- Create: `src/app/api/github/blame/route.ts`

- [ ] **Step 1: Create the route**

```ts
// src/app/api/github/blame/route.ts
import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  const path = req.nextUrl.searchParams.get("path");
  const ref = req.nextUrl.searchParams.get("ref") || undefined;

  if (!owner || !repo || !path) {
    return NextResponse.json(
      { error: "owner, repo, and path required" },
      { status: 400 }
    );
  }

  try {
    const { data } = await octokit.rest.repos.listCommits({
      owner,
      repo,
      path,
      sha: ref,
      per_page: 100,
    });

    const commits = data.map((c) => ({
      sha: c.sha.substring(0, 7),
      fullSha: c.sha,
      message: c.commit.message.split("\n")[0],
      author: c.commit.author?.name || c.author?.login || "unknown",
      authorAvatar: c.author?.avatar_url || null,
      date: c.commit.author?.date || null,
      htmlUrl: c.html_url,
    }));

    return NextResponse.json({ commits });
  } catch (error: unknown) {
    const status = (error as { status?: number }).status;
    if (status === 404) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    throw error;
  }
});
```

- [ ] **Step 2: Commit**

```bash
git add src/app/api/github/blame/route.ts
git commit -m "feat: add /api/github/blame route for file commit history"
```

---

## Chunk 2: Core Components

### Task 6: Create TanStack Query Hooks

**Files:**
- Create: `src/hooks/use-repo-tree.ts`
- Create: `src/hooks/use-file-content.ts`

- [ ] **Step 1: Create the tree hook**

```ts
// src/hooks/use-repo-tree.ts
"use client";

import { useQuery } from "@tanstack/react-query";

export interface TreeEntry {
  path: string;
  mode: string;
  type: "blob" | "tree";
  sha: string;
  size?: number;
}

interface TreeResponse {
  sha: string;
  tree: TreeEntry[];
  truncated: boolean;
}

export function useRepoTree(owner: string, repo: string, sha: string) {
  return useQuery<TreeResponse>({
    queryKey: ["tree", owner, repo, sha],
    queryFn: async () => {
      const res = await fetch(
        `/api/github/tree?owner=${owner}&repo=${repo}&sha=${sha}`
      );
      if (!res.ok) throw new Error("Failed to fetch tree");
      return res.json();
    },
    staleTime: 30 * 60 * 1000, // 30 minutes
  });
}
```

- [ ] **Step 2: Create the file content hook**

```ts
// src/hooks/use-file-content.ts
"use client";

import { useQuery } from "@tanstack/react-query";

export interface FileData {
  type: "file";
  name: string;
  path: string;
  size: number;
  sha: string;
  content: string | null;
  encoding: string;
  downloadUrl: string | null;
  htmlUrl: string | null;
}

export function useFileContent(
  owner: string,
  repo: string,
  path: string,
  ref?: string
) {
  return useQuery<FileData>({
    queryKey: ["blob", owner, repo, path, ref],
    queryFn: async () => {
      const params = new URLSearchParams({ owner, repo, path });
      if (ref) params.set("ref", ref);
      const res = await fetch(`/api/github/blob?${params}`);
      if (!res.ok) throw new Error("Failed to fetch file");
      return res.json();
    },
    staleTime: 10 * 60 * 1000, // 10 minutes
  });
}
```

- [ ] **Step 3: Commit**

```bash
git add src/hooks/
git commit -m "feat: add TanStack Query hooks for repo tree and file content"
```

---

### Task 7: Create Breadcrumbs Component

**Files:**
- Create: `src/components/viewer/breadcrumbs.tsx`

- [ ] **Step 1: Create the component**

```tsx
// src/components/viewer/breadcrumbs.tsx
"use client";

import Link from "next/link";

interface BreadcrumbsProps {
  owner: string;
  repo: string;
  branch: string;
  path: string[];
  type: "tree" | "blob";
}

export function Breadcrumbs({ owner, repo, branch, path, type }: BreadcrumbsProps) {
  const segments = path.filter(Boolean);

  return (
    <nav className="flex items-center gap-1.5 text-sm font-mono overflow-x-auto">
      <Link
        href={`/${owner}/${repo}/tree/${branch}`}
        className="text-[#00f0ff] hover:underline shrink-0"
      >
        {repo}
      </Link>

      {segments.map((segment, i) => {
        const isLast = i === segments.length - 1;
        const segmentPath = segments.slice(0, i + 1).join("/");
        const linkType = isLast ? type : "tree";

        return (
          <span key={segmentPath} className="flex items-center gap-1.5">
            <span className="text-[#555570]">/</span>
            {isLast ? (
              <span className="text-[#e0e0ff] font-semibold">{segment}</span>
            ) : (
              <Link
                href={`/${owner}/${repo}/${linkType}/${branch}/${segmentPath}`}
                className="text-[#00f0ff] hover:underline"
              >
                {segment}
              </Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/viewer/breadcrumbs.tsx
git commit -m "feat: add breadcrumbs navigation component for code viewer"
```

---

### Task 8: Create File Tree Component

**Files:**
- Create: `src/components/viewer/file-tree.tsx`
- Create: `src/components/viewer/file-tree-item.tsx`

- [ ] **Step 1: Create file tree item**

```tsx
// src/components/viewer/file-tree-item.tsx
"use client";

import Link from "next/link";
import { Folder, File, FileCode, FileText, Image, FileJson } from "lucide-react";

interface FileTreeItemProps {
  name: string;
  path: string;
  type: "blob" | "tree";
  owner: string;
  repo: string;
  branch: string;
  depth: number;
}

function getFileIcon(name: string, type: "blob" | "tree") {
  if (type === "tree") return <Folder size={16} className="text-[#00f0ff]" />;

  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const codeExts = ["ts", "tsx", "js", "jsx", "py", "rs", "go", "java", "c", "cpp", "rb", "php"];
  const docExts = ["md", "txt", "rst", "adoc"];
  const imgExts = ["png", "jpg", "jpeg", "gif", "svg", "webp", "ico"];
  const jsonExts = ["json", "yaml", "yml", "toml"];

  if (codeExts.includes(ext)) return <FileCode size={16} className="text-[#b44dff]" />;
  if (docExts.includes(ext)) return <FileText size={16} className="text-[#39ff14]" />;
  if (imgExts.includes(ext)) return <Image size={16} className="text-[#ff6e27]" />;
  if (jsonExts.includes(ext)) return <FileJson size={16} className="text-[#ff2d95]" />;
  return <File size={16} className="text-[#8888aa]" />;
}

export function FileTreeItem({
  name, path, type, owner, repo, branch, depth,
}: FileTreeItemProps) {
  const linkType = type === "tree" ? "tree" : "blob";
  const href = `/${owner}/${repo}/${linkType}/${branch}/${path}`;

  return (
    <Link
      href={href}
      className="flex items-center gap-2 px-3 py-1.5 hover:bg-[#1a1a2e] transition-colors text-sm"
      style={{ paddingLeft: `${12 + depth * 16}px` }}
    >
      {getFileIcon(name, type)}
      <span className="text-[#e0e0ff] truncate">{name}</span>
    </Link>
  );
}
```

- [ ] **Step 2: Create file tree container**

```tsx
// src/components/viewer/file-tree.tsx
"use client";

import { useMemo } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useRef } from "react";
import { FileTreeItem } from "./file-tree-item";
import type { TreeEntry } from "@/hooks/use-repo-tree";

interface TreeNode {
  name: string;
  path: string;
  type: "blob" | "tree";
  depth: number;
}

function buildSortedTree(entries: TreeEntry[]): TreeNode[] {
  // Sort: directories first, then alphabetical
  const sorted = [...entries].sort((a, b) => {
    if (a.type !== b.type) return a.type === "tree" ? -1 : 1;
    return a.path.localeCompare(b.path);
  });

  return sorted.map((entry) => ({
    name: entry.path.split("/").pop() || entry.path,
    path: entry.path,
    type: entry.type,
    depth: entry.path.split("/").length - 1,
  }));
}

interface FileTreeProps {
  entries: TreeEntry[];
  owner: string;
  repo: string;
  branch: string;
  currentPath?: string;
}

export function FileTree({ entries, owner, repo, branch, currentPath }: FileTreeProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  const nodes = useMemo(() => {
    // Filter to show entries under the current path
    const prefix = currentPath ? `${currentPath}/` : "";
    const filtered = entries.filter((e) => {
      if (!currentPath) {
        // Root: show only top-level entries
        return !e.path.includes("/");
      }
      // Show direct children of currentPath
      const relativePath = e.path.startsWith(prefix)
        ? e.path.slice(prefix.length)
        : null;
      return relativePath && !relativePath.includes("/");
    });
    return buildSortedTree(filtered);
  }, [entries, currentPath]);

  const virtualizer = useVirtualizer({
    count: nodes.length,
    getScrollElement: () => containerRef.current,
    estimateSize: () => 32,
    overscan: 20,
  });

  return (
    <div
      ref={containerRef}
      className="overflow-auto h-full border-r border-[#2a2a3a]"
    >
      <div
        style={{
          height: `${virtualizer.getTotalSize()}px`,
          width: "100%",
          position: "relative",
        }}
      >
        {virtualizer.getVirtualItems().map((virtualRow) => {
          const node = nodes[virtualRow.index];
          return (
            <div
              key={node.path}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: "100%",
                height: `${virtualRow.size}px`,
                transform: `translateY(${virtualRow.start}px)`,
              }}
            >
              <FileTreeItem
                name={node.name}
                path={node.path}
                type={node.type}
                owner={owner}
                repo={repo}
                branch={branch}
                depth={0}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add src/components/viewer/file-tree.tsx src/components/viewer/file-tree-item.tsx
git commit -m "feat: add virtualized file tree component with file-type icons"
```

---

### Task 9: Create Code View Component

**Files:**
- Create: `src/components/viewer/code-view.tsx`
- Create: `src/components/viewer/file-header.tsx`

- [ ] **Step 1: Create file header bar**

```tsx
// src/components/viewer/file-header.tsx
import { FileCode, Download, ExternalLink, History, GitBranch } from "lucide-react";
import Link from "next/link";

interface FileHeaderProps {
  path: string;
  size: number;
  lineCount: number;
  language: string;
  downloadUrl: string | null;
  htmlUrl: string | null;
  owner: string;
  repo: string;
  branch: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function FileHeader({
  path, size, lineCount, language, downloadUrl, htmlUrl, owner, repo, branch,
}: FileHeaderProps) {
  return (
    <div className="flex items-center justify-between px-4 py-2 bg-[#16162a] border border-[#2a2a3a] rounded-t-lg">
      <div className="flex items-center gap-3 text-sm">
        <FileCode size={16} className="text-[#b44dff]" />
        <span className="text-[#e0e0ff] font-mono">{path.split("/").pop()}</span>
        <span className="text-[#555570]">{formatBytes(size)}</span>
        <span className="text-[#555570]">{lineCount} lines</span>
        <span className="px-2 py-0.5 text-xs rounded bg-[#2a2a3a] text-[#8888aa]">
          {language}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <Link
          href={`/${owner}/${repo}/commits?path=${encodeURIComponent(path)}`}
          className="p-1.5 text-[#8888aa] hover:text-[#00f0ff] transition-colors"
          title="History"
        >
          <History size={16} />
        </Link>
        {downloadUrl && (
          <a
            href={downloadUrl}
            className="p-1.5 text-[#8888aa] hover:text-[#00f0ff] transition-colors"
            title="Download"
            download
          >
            <Download size={16} />
          </a>
        )}
        {htmlUrl && (
          <a
            href={htmlUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="p-1.5 text-[#8888aa] hover:text-[#00f0ff] transition-colors"
            title="Open on GitHub"
          >
            <ExternalLink size={16} />
          </a>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Create code view component**

```tsx
// src/components/viewer/code-view.tsx
"use client";

import { useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";

interface CodeViewProps {
  html: string; // Pre-rendered HTML from Shiki (server-side)
  lineCount: number;
}

export function CodeView({ html, lineCount }: CodeViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const searchParams = useSearchParams();

  // Handle line highlighting from URL hash
  useEffect(() => {
    const hash = window.location.hash;
    if (!hash || !containerRef.current) return;

    const match = hash.match(/^#L(\d+)(?:-L(\d+))?$/);
    if (!match) return;

    const startLine = parseInt(match[1], 10);
    const endLine = match[2] ? parseInt(match[2], 10) : startLine;

    // Highlight lines
    const lines = containerRef.current.querySelectorAll(".line");
    lines.forEach((line, i) => {
      const lineNum = i + 1;
      if (lineNum >= startLine && lineNum <= endLine) {
        line.classList.add("bg-[#1a1a3a]");
      }
    });

    // Scroll to the start line
    const targetLine = lines[startLine - 1];
    if (targetLine) {
      targetLine.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [html]);

  // Click handler for line numbers
  function handleClick(e: React.MouseEvent) {
    const target = e.target as HTMLElement;
    const lineNum = target.closest("[data-line]")?.getAttribute("data-line");
    if (lineNum) {
      window.history.replaceState(null, "", `#L${lineNum}`);
    }
  }

  return (
    <div
      ref={containerRef}
      className="overflow-auto border border-t-0 border-[#2a2a3a] rounded-b-lg bg-[#0d0d1a]"
      onClick={handleClick}
    >
      <div
        className="font-mono text-sm leading-6 p-4 [&_.line]:px-4 [&_.line]:min-h-[1.5rem] [&_.line]:hover:bg-[#12122a]"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add src/components/viewer/code-view.tsx src/components/viewer/file-header.tsx
git commit -m "feat: add code view and file header components for syntax-highlighted display"
```

---

## Chunk 3: Pages

### Task 10: Build the Tree Page (Directory Browser)

**Files:**
- Create: `src/app/(viewer)/[owner]/[repo]/tree/[[...path]]/page.tsx`

- [ ] **Step 1: Create the tree page**

```tsx
// src/app/(viewer)/[owner]/[repo]/tree/[[...path]]/page.tsx
"use client";

import { use } from "react";
import { useRepoTree } from "@/hooks/use-repo-tree";
import { FileTree } from "@/components/viewer/file-tree";
import { Breadcrumbs } from "@/components/viewer/breadcrumbs";

interface TreePageProps {
  params: Promise<{ owner: string; repo: string; path?: string[] }>;
}

export default function TreePage({ params }: TreePageProps) {
  const { owner, repo, path: pathSegments } = use(params);

  // First segment is the branch, rest is the file path
  const branch = pathSegments?.[0] || "main";
  const filePath = pathSegments?.slice(1) || [];
  const currentPath = filePath.join("/");

  const { data, isLoading, error } = useRepoTree(owner, repo, branch);

  if (isLoading) {
    return (
      <div className="p-6">
        <div className="animate-pulse space-y-2">
          {Array.from({ length: 15 }).map((_, i) => (
            <div key={i} className="h-8 bg-[#16162a] rounded" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 text-center text-[#ff2d95]">
        Failed to load repository tree.
      </div>
    );
  }

  return (
    <div className="p-6">
      <div className="mb-4">
        <Breadcrumbs
          owner={owner}
          repo={repo}
          branch={branch}
          path={filePath}
          type="tree"
        />
      </div>

      <div className="border border-[#2a2a3a] rounded-lg bg-[#12121f] overflow-hidden">
        <div className="max-h-[calc(100vh-200px)]">
          <FileTree
            entries={data.tree}
            owner={owner}
            repo={repo}
            branch={branch}
            currentPath={currentPath}
          />
        </div>
      </div>

      {data.truncated && (
        <p className="mt-2 text-sm text-[#ff6e27]">
          This repository has too many files to display completely.
        </p>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Test**

```bash
npm run dev
```

Navigate to `http://localhost:6809/facebook/react/tree/main`. Should display the file tree.

- [ ] **Step 3: Commit**

```bash
git add "src/app/(viewer)/[owner]/[repo]/tree/"
git commit -m "feat: add directory browser page with virtualized file tree"
```

---

### Task 11: Build the Blob Page (File Viewer)

**Files:**
- Create: `src/app/(viewer)/[owner]/[repo]/blob/[[...path]]/page.tsx`

- [ ] **Step 1: Create the blob page**

This page has a server component wrapper (for Shiki) and a client component for interactivity.

```tsx
// src/app/(viewer)/[owner]/[repo]/blob/[[...path]]/page.tsx
import { getHighlighter, getLanguageFromPath } from "@/lib/shiki";
import { auth, type SessionWithToken } from "@/lib/auth";
import { createGitHubClient } from "@/lib/github-client";
import { Breadcrumbs } from "@/components/viewer/breadcrumbs";
import { FileHeader } from "@/components/viewer/file-header";
import { CodeView } from "@/components/viewer/code-view";

interface BlobPageProps {
  params: Promise<{ owner: string; repo: string; path: string[] }>;
}

export default async function BlobPage({ params }: BlobPageProps) {
  const { owner, repo, path: pathSegments } = await params;
  const branch = pathSegments[0] || "main";
  const filePath = pathSegments.slice(1).join("/");

  if (!filePath) {
    return (
      <div className="p-6 text-[#8888aa]">No file path specified.</div>
    );
  }

  // Fetch file content server-side
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.accessToken) {
    return <div className="p-6 text-[#ff2d95]">Not authenticated.</div>;
  }

  const octokit = createGitHubClient(session.accessToken);

  let fileData;
  try {
    const { data } = await octokit.rest.repos.getContent({
      owner,
      repo,
      path: filePath,
      ref: branch,
    });

    if (Array.isArray(data) || data.type !== "file") {
      return <div className="p-6 text-[#8888aa]">Not a file.</div>;
    }

    fileData = data;
  } catch {
    return <div className="p-6 text-[#ff2d95]">File not found.</div>;
  }

  // Decode content
  const content =
    fileData.content && fileData.encoding === "base64"
      ? Buffer.from(fileData.content, "base64").toString("utf-8")
      : null;

  // Check if binary
  const imageExts = ["png", "jpg", "jpeg", "gif", "svg", "webp", "ico"];
  const ext = filePath.split(".").pop()?.toLowerCase() ?? "";
  const isImage = imageExts.includes(ext);

  if (!content && !isImage) {
    return (
      <div className="p-6">
        <Breadcrumbs owner={owner} repo={repo} branch={branch} path={pathSegments.slice(1)} type="blob" />
        <div className="mt-4 border border-[#2a2a3a] rounded-lg bg-[#12121f] p-8 text-center">
          <p className="text-[#8888aa]">Binary file ({(fileData.size / 1024).toFixed(1)} KB)</p>
          {fileData.download_url && (
            <a
              href={fileData.download_url}
              className="mt-2 inline-block px-4 py-2 bg-[#00f0ff] text-[#0a0a14] rounded font-semibold text-sm hover:opacity-90"
              download
            >
              Download
            </a>
          )}
        </div>
      </div>
    );
  }

  if (isImage && fileData.download_url) {
    return (
      <div className="p-6">
        <Breadcrumbs owner={owner} repo={repo} branch={branch} path={pathSegments.slice(1)} type="blob" />
        <div className="mt-4 border border-[#2a2a3a] rounded-lg bg-[#12121f] p-8 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={fileData.download_url}
            alt={filePath}
            className="max-w-full max-h-[600px] mx-auto rounded"
          />
        </div>
      </div>
    );
  }

  // Syntax highlight with Shiki
  const language = getLanguageFromPath(filePath);
  const highlighter = await getHighlighter();
  const lineCount = (content || "").split("\n").length;

  let html: string;
  try {
    html = highlighter.codeToHtml(content || "", {
      lang: language,
      theme: "github-dark",
    });
  } catch {
    // Fallback for unsupported languages
    html = highlighter.codeToHtml(content || "", {
      lang: "plaintext",
      theme: "github-dark",
    });
  }

  return (
    <div className="p-6">
      <div className="mb-4">
        <Breadcrumbs
          owner={owner}
          repo={repo}
          branch={branch}
          path={pathSegments.slice(1)}
          type="blob"
        />
      </div>

      <FileHeader
        path={filePath}
        size={fileData.size}
        lineCount={lineCount}
        language={language}
        downloadUrl={fileData.download_url}
        htmlUrl={fileData.html_url}
        owner={owner}
        repo={repo}
        branch={branch}
      />
      <CodeView html={html} lineCount={lineCount} />
    </div>
  );
}
```

- [ ] **Step 2: Test**

```bash
npm run dev
```

Navigate to `http://localhost:6809/facebook/react/blob/main/README.md`. Should display syntax-highlighted content.

Try a TypeScript file: `http://localhost:6809/vercel/next.js/blob/canary/packages/next/src/server/app-render/index.ts`

- [ ] **Step 3: Verify build**

```bash
npm run build
```

- [ ] **Step 4: Commit**

```bash
git add "src/app/(viewer)/[owner]/[repo]/blob/"
git commit -m "feat: add file viewer page with Shiki syntax highlighting and image support"
```

---

### Task 12: Update Repo Layout with Real Data

**Files:**
- Modify: `src/app/(viewer)/[owner]/[repo]/layout.tsx`

- [ ] **Step 1: Replace the shell layout with a data-fetching version**

Update the layout to fetch real repo metadata from GitHub and display stats, while keeping the existing structure pattern.

Key changes:
- Fetch repo data via Octokit in the server component
- Display star/fork/watcher counts
- Make Code tab link to `/tree/{defaultBranch}`
- Add "Open on GitHub" link
- Pass repo metadata through context or data attributes for child pages

- [ ] **Step 2: Update the repo overview page**

Replace the placeholder in `page.tsx` with README fetching (reuse existing `/api/repos/[id]/readme` pattern or fetch directly).

- [ ] **Step 3: Test and commit**

```bash
npm run dev
```

Navigate to `http://localhost:6809/facebook/react`. Should show repo stats and README.

```bash
git add "src/app/(viewer)/[owner]/[repo]/layout.tsx" "src/app/(viewer)/[owner]/[repo]/page.tsx"
git commit -m "feat: update repo layout with real metadata and README overview"
```

---

### Task 13: Add "Open Full View" to GitHubViewerPane

**Files:**
- Modify: `src/components/github-viewer/file-tree-browser.tsx`

- [ ] **Step 1: Add navigation link**

In the existing `FileTreeBrowser` component, add an "Open full view" button/link that navigates to `/${owner}/${repo}/tree/${branch}/${currentPath}`.

This connects the existing slide-over panel experience to the new full-screen code browser.

- [ ] **Step 2: Test and commit**

Open the GitHubViewerPane on any repo, navigate the Code tab, click "Open full view". Should navigate to the viewer route.

```bash
git add src/components/github-viewer/file-tree-browser.tsx
git commit -m "feat: add 'Open full view' link from GitHubViewerPane to full code browser"
```

---

## Chunk 4: Commits and Branches Pages

### Task 14: Create Commits Page

**Files:**
- Create: `src/app/(viewer)/[owner]/[repo]/commits/page.tsx`

- [ ] **Step 1: Create the page**

Server component that fetches commits via Octokit. Supports `?path=` query param for per-file history. Displays: commit message, author, date, SHA link, avatar.

Reuse the visual patterns from the existing `CommitsTab` component in `src/components/github-viewer/`.

- [ ] **Step 2: Test and commit**

Navigate to `http://localhost:6809/facebook/react/commits`. Should show commit history.

```bash
git add "src/app/(viewer)/[owner]/[repo]/commits/"
git commit -m "feat: add commits page with per-file history support"
```

---

### Task 15: Create Branches Page

**Files:**
- Create: `src/app/(viewer)/[owner]/[repo]/branches/page.tsx`

- [ ] **Step 1: Create the page**

Server component listing branches and tags. Reuse patterns from existing `ManagementTab` branch listing. Show: branch name, protected badge, default badge.

- [ ] **Step 2: Test and commit**

```bash
git add "src/app/(viewer)/[owner]/[repo]/branches/"
git commit -m "feat: add branches and tags listing page"
```

---

## Verification Checklist

- [ ] `npm run build` passes
- [ ] File tree loads at `/{owner}/{repo}/tree/{branch}`
- [ ] Files display with syntax highlighting at `/{owner}/{repo}/blob/{branch}/{path}`
- [ ] Breadcrumbs navigate correctly at every level
- [ ] Binary files show download button (not crash)
- [ ] Images render inline
- [ ] Line number linking works (`#L42`)
- [ ] Commits page loads at `/{owner}/{repo}/commits`
- [ ] Branches page loads at `/{owner}/{repo}/branches`
- [ ] "Open full view" from GitHubViewerPane navigates to code browser
- [ ] Existing dashboard and all features still work
