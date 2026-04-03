# Phase 3a: Code Editing — Implementation Plan

> **For agentic workers:** REQUIRED: Use lril-superpowers:subagent-driven-development (if subagents available) or lril-superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable in-browser file editing with Monaco editor, commit to current or new branch, optional PR creation — so users can make quick edits without leaving RepoVault.

**Architecture:** Adds a lazy-loaded Monaco editor to the existing blob page via a dual-mode client wrapper (Shiki read-only default, Monaco edit mode). Two new API routes handle file commits and branch creation. A branch selector dropdown enables browsing any branch in both the blob page and file tree. The commit dialog supports committing to the current branch or creating a new one with optional PR creation.

**Tech Stack:** Next.js App Router, @monaco-editor/react, Octokit REST API, React Query, lucide-react, Tailwind CSS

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

---

## Chunk 1: Dependencies & API Routes

### Task 1: Install Monaco Editor

- [ ] **Step 1: Install the package**

Run: `npm install @monaco-editor/react`

- [ ] **Step 2: Commit**

```bash
git add package.json package-lock.json
git commit -m "chore: add @monaco-editor/react dependency"
```

---

### Task 2: Create/Update File API Route

**Files:**
- Create: `src/app/api/github/repos/contents/route.ts`

- [ ] **Step 1: Create the route file**

```typescript
// src/app/api/github/repos/contents/route.ts
import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const PUT = withGitHubSession(async (req, octokit) => {
  const { owner, repo, path, content, message, sha, branch } = await req.json();

  if (!owner || !repo || !path || !content || !message) {
    return NextResponse.json(
      { error: "owner, repo, path, content, and message are required" },
      { status: 400 }
    );
  }

  const params: {
    owner: string;
    repo: string;
    path: string;
    message: string;
    content: string;
    sha?: string;
    branch?: string;
  } = {
    owner,
    repo,
    path,
    message,
    content, // must be base64-encoded
  };

  if (sha) params.sha = sha; // required for updates, omit for new files
  if (branch) params.branch = branch;

  const { data } = await octokit.rest.repos.createOrUpdateFileContents(params);

  return NextResponse.json({
    content: {
      name: data.content?.name,
      path: data.content?.path,
      sha: data.content?.sha,
    },
    commit: {
      sha: data.commit.sha,
      message: data.commit.message,
    },
  });
});
```

- [ ] **Step 2: Commit**

```bash
git add src/app/api/github/repos/contents/route.ts
git commit -m "feat(editor): add create/update file API route"
```

---

### Task 3: Create Branch API Route

**Files:**
- Create: `src/app/api/github/repos/branches/route.ts`

- [ ] **Step 1: Create the route file**

```typescript
// src/app/api/github/repos/branches/route.ts
import { NextRequest, NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const POST = withGitHubSession(async (req, octokit) => {
  const { owner, repo, branch, sha } = await req.json();

  if (!owner || !repo || !branch || !sha) {
    return NextResponse.json(
      { error: "owner, repo, branch, and sha are required" },
      { status: 400 }
    );
  }

  const { data } = await octokit.rest.git.createRef({
    owner,
    repo,
    ref: `refs/heads/${branch}`,
    sha,
  });

  return NextResponse.json({
    ref: data.ref,
    sha: data.object.sha,
  });
});
```

- [ ] **Step 2: Commit**

```bash
git add src/app/api/github/repos/branches/route.ts
git commit -m "feat(editor): add create branch API route"
```

---

## Chunk 2: Hooks

### Task 4: File Editor Hooks

**Files:**
- Create: `src/hooks/use-file-editor.ts`

- [ ] **Step 1: Create the hooks file**

```typescript
// src/hooks/use-file-editor.ts
"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";

export function useCommitFile() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: {
      owner: string;
      repo: string;
      path: string;
      content: string; // base64
      message: string;
      sha?: string;
      branch?: string;
    }) => {
      const res = await fetch("/api/github/repos/contents", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to commit file");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["branches"] });
    },
  });
}

export function useCreateBranch() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: {
      owner: string;
      repo: string;
      branch: string;
      sha: string;
    }) => {
      const res = await fetch("/api/github/repos/branches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to create branch");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["branches"] });
    },
  });
}
```

- [ ] **Step 2: Commit**

```bash
git add src/hooks/use-file-editor.ts
git commit -m "feat(editor): add commit file and create branch hooks"
```

---

## Chunk 3: Editor Components

### Task 5: Monaco Code Editor Wrapper

**Files:**
- Create: `src/components/editor/code-editor.tsx`

- [ ] **Step 1: Create the component**

```typescript
// src/components/editor/code-editor.tsx
"use client";
import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";

const MonacoEditor = dynamic(() => import("@monaco-editor/react"), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center h-[400px] bg-[#0a0a14]">
      <Loader2 className="w-5 h-5 text-[#00f0ff] animate-spin" />
    </div>
  ),
});

// Map common file extensions to Monaco language IDs
const EXTENSION_TO_LANGUAGE: Record<string, string> = {
  ts: "typescript",
  tsx: "typescript",
  js: "javascript",
  jsx: "javascript",
  json: "json",
  md: "markdown",
  mdx: "markdown",
  py: "python",
  rs: "rust",
  go: "go",
  java: "java",
  rb: "ruby",
  css: "css",
  scss: "scss",
  html: "html",
  xml: "xml",
  yml: "yaml",
  yaml: "yaml",
  toml: "ini",
  sh: "shell",
  bash: "shell",
  sql: "sql",
  graphql: "graphql",
  dockerfile: "dockerfile",
  c: "c",
  cpp: "cpp",
  h: "c",
  hpp: "cpp",
  cs: "csharp",
  swift: "swift",
  kt: "kotlin",
  php: "php",
  lua: "lua",
};

function getLanguageFromFileName(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower === "dockerfile") return "dockerfile";
  if (lower === "makefile") return "makefile";
  const ext = lower.split(".").pop() || "";
  return EXTENSION_TO_LANGUAGE[ext] || "plaintext";
}

interface CodeEditorProps {
  value: string;
  fileName: string;
  onChange?: (value: string) => void;
  readOnly?: boolean;
}

export function CodeEditor({
  value,
  fileName,
  onChange,
  readOnly = false,
}: CodeEditorProps) {
  const language = getLanguageFromFileName(fileName);

  return (
    <div className="border border-[#2a2a3a] rounded-b-lg overflow-hidden">
      <MonacoEditor
        height="500px"
        language={language}
        value={value}
        onChange={(val) => onChange?.(val || "")}
        theme="vs-dark"
        options={{
          readOnly,
          minimap: { enabled: false },
          fontSize: 13,
          fontFamily: "'SF Mono', 'Fira Code', 'Cascadia Code', monospace",
          lineNumbers: "on",
          scrollBeyondLastLine: false,
          wordWrap: "on",
          padding: { top: 12 },
          renderLineHighlight: "line",
          cursorBlinking: "smooth",
          smoothScrolling: true,
          bracketPairColorization: { enabled: true },
        }}
        beforeMount={(monaco) => {
          monaco.editor.defineTheme("cyberpunk", {
            base: "vs-dark",
            inherit: true,
            rules: [
              { token: "keyword", foreground: "b44dff", fontStyle: "bold" },
              { token: "string", foreground: "39ff14" },
              { token: "number", foreground: "ff6e27" },
              { token: "comment", foreground: "8888aa", fontStyle: "italic" },
              { token: "type", foreground: "ff6e27" },
              { token: "function", foreground: "00f0ff" },
              { token: "variable", foreground: "e0e0ff" },
              { token: "operator", foreground: "8888aa" },
              { token: "delimiter", foreground: "8888aa" },
              { token: "tag", foreground: "ff2d95" },
              { token: "attribute.name", foreground: "b44dff" },
              { token: "attribute.value", foreground: "39ff14" },
            ],
            colors: {
              "editor.background": "#0a0a14",
              "editor.foreground": "#e0e0ff",
              "editor.lineHighlightBackground": "#16162a",
              "editor.selectionBackground": "#00f0ff30",
              "editor.inactiveSelectionBackground": "#00f0ff15",
              "editorLineNumber.foreground": "#555570",
              "editorLineNumber.activeForeground": "#00f0ff",
              "editorCursor.foreground": "#00f0ff",
              "editorWhitespace.foreground": "#2a2a3a",
              "editorIndentGuide.background": "#2a2a3a",
              "editorIndentGuide.activeBackground": "#555570",
              "editor.wordHighlightBackground": "#00f0ff15",
              "editorBracketMatch.background": "#00f0ff20",
              "editorBracketMatch.border": "#00f0ff50",
            },
          });
        }}
        onMount={(editor, monaco) => {
          monaco.editor.setTheme("cyberpunk");
        }}
      />
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/editor/code-editor.tsx
git commit -m "feat(editor): add Monaco code editor wrapper with cyberpunk theme"
```

---

### Task 6: Branch Selector Component

**Files:**
- Create: `src/components/editor/branch-selector.tsx`

- [ ] **Step 1: Create the component**

This is similar to the `branch-picker.tsx` from Phase 1 but designed for navigation (selecting a branch navigates to the file on that branch) rather than form input.

```typescript
// src/components/editor/branch-selector.tsx
"use client";
import { useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, GitBranch, Search } from "lucide-react";
import { useBranches } from "@/hooks/use-pr";

interface BranchSelectorProps {
  owner: string;
  repo: string;
  currentBranch: string;
  /** Path to navigate to on branch change. E.g., "src/lib/auth.ts" */
  filePath?: string;
  /** "blob" or "tree" — determines URL structure */
  viewType?: "blob" | "tree";
}

export function BranchSelector({
  owner,
  repo,
  currentBranch,
  filePath,
  viewType = "blob",
}: BranchSelectorProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const router = useRouter();
  const { data: branchData } = useBranches(owner, repo);
  const branches = branchData?.branches ?? [];

  const filtered = useMemo(
    () =>
      branches.filter((b: { name: string }) =>
        b.name.toLowerCase().includes(search.toLowerCase())
      ),
    [branches, search]
  );

  const handleSelect = (branchName: string) => {
    setOpen(false);
    setSearch("");
    const pathPart = filePath ? `/${filePath}` : "";
    router.push(`/${owner}/${repo}/${viewType}/${branchName}${pathPart}`);
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 px-3 py-1.5 bg-[#16162a] border border-[#2a2a3a] rounded-md text-sm hover:border-[#00f0ff]/30 transition-colors"
      >
        <GitBranch className="w-3.5 h-3.5 text-[#00f0ff]" />
        <span className="text-[#00f0ff] font-mono text-xs">{currentBranch}</span>
        <ChevronDown className="w-3 h-3 text-[#8888aa]" />
      </button>

      {open && (
        <div className="absolute z-50 mt-1 w-64 bg-[#16162a] border border-[#2a2a3a] rounded-md shadow-lg shadow-black/50 overflow-hidden">
          <div className="p-2 border-b border-[#2a2a3a]">
            <div className="flex items-center gap-2 px-2 py-1 bg-[#0a0a14] rounded">
              <Search className="w-3 h-3 text-[#8888aa]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter branches..."
                className="flex-1 bg-transparent text-sm text-[#e0e0ff] outline-none placeholder-[#8888aa]/50"
                autoFocus
              />
            </div>
          </div>
          <div className="overflow-y-auto max-h-48">
            {filtered.map((branch: { name: string; protected?: boolean }) => (
              <button
                key={branch.name}
                type="button"
                onClick={() => handleSelect(branch.name)}
                className={`w-full px-3 py-2 text-left text-sm flex items-center gap-2 hover:bg-[#00f0ff]/5 ${
                  branch.name === currentBranch
                    ? "bg-[#00f0ff]/10 text-[#00f0ff]"
                    : "text-[#e0e0ff]"
                }`}
              >
                <GitBranch className="w-3 h-3" />
                <span className="truncate font-mono text-xs">{branch.name}</span>
              </button>
            ))}
            {filtered.length === 0 && (
              <div className="px-3 py-4 text-sm text-[#8888aa] text-center">
                No branches match
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/editor/branch-selector.tsx
git commit -m "feat(editor): add branch selector component for navigation"
```

---

### Task 7: Commit Dialog Component

**Files:**
- Create: `src/components/editor/commit-dialog.tsx`

- [ ] **Step 1: Create the component**

```typescript
// src/components/editor/commit-dialog.tsx
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { X, Loader2, GitCommit } from "lucide-react";
import { useCommitFile, useCreateBranch } from "@/hooks/use-file-editor";

interface CommitDialogProps {
  owner: string;
  repo: string;
  branch: string;
  filePath: string;
  fileName: string;
  content: string; // raw text content
  sha: string;
  onClose: () => void;
  onSuccess: () => void;
}

export function CommitDialog({
  owner,
  repo,
  branch,
  filePath,
  fileName,
  content,
  sha,
  onClose,
  onSuccess,
}: CommitDialogProps) {
  const router = useRouter();
  const commitFile = useCommitFile();
  const createBranch = useCreateBranch();

  const [message, setMessage] = useState(`Update ${fileName}`);
  const [description, setDescription] = useState("");
  const [branchMode, setBranchMode] = useState<"current" | "new">("current");
  const [newBranchName, setNewBranchName] = useState("");
  const [openPR, setOpenPR] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [committing, setCommitting] = useState(false);

  const handleSubmit = async () => {
    setError(null);
    setCommitting(true);

    const fullMessage = description
      ? `${message}\n\n${description}`
      : message;

    const base64Content = btoa(unescape(encodeURIComponent(content)));

    try {
      let targetBranch = branch;

      if (branchMode === "new") {
        if (!newBranchName.trim()) {
          setError("Branch name is required");
          setCommitting(false);
          return;
        }

        // Get the current branch HEAD SHA to create new branch from
        const branchRes = await fetch(
          `/api/github/branches?owner=${owner}&repo=${repo}`
        );
        const branchData = await branchRes.json();
        const currentBranchData = branchData.branches?.find(
          (b: { name: string }) => b.name === branch
        );

        if (!currentBranchData) {
          setError("Could not find current branch");
          setCommitting(false);
          return;
        }

        await createBranch.mutateAsync({
          owner,
          repo,
          branch: newBranchName.trim(),
          sha: currentBranchData.commit?.sha || currentBranchData.sha,
        });

        targetBranch = newBranchName.trim();
      }

      await commitFile.mutateAsync({
        owner,
        repo,
        path: filePath,
        content: base64Content,
        message: fullMessage,
        sha,
        branch: targetBranch,
      });

      onSuccess();

      if (branchMode === "new" && openPR) {
        router.push(
          `/${owner}/${repo}/pulls/new?head=${encodeURIComponent(targetBranch)}&base=${encodeURIComponent(branch)}`
        );
      } else {
        router.push(
          `/${owner}/${repo}/blob/${targetBranch}/${filePath}`
        );
        router.refresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to commit");
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Dialog */}
      <div className="relative w-[500px] bg-[#12121f] border border-[#2a2a3a] rounded-xl overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#2a2a3a]">
          <div>
            <h3 className="text-sm font-semibold text-[#e0e0ff]">
              Commit changes
            </h3>
            <p className="text-xs text-[#8888aa] mt-0.5">{filePath}</p>
          </div>
          <button
            onClick={onClose}
            className="text-[#8888aa] hover:text-[#e0e0ff]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 py-4 space-y-4">
          {/* Commit message */}
          <div>
            <label className="block text-[11px] text-[#8888aa] uppercase tracking-wider mb-1">
              Commit message
            </label>
            <input
              type="text"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full px-3 py-2 bg-[#16162a] border border-[#2a2a3a] rounded-md text-[#e0e0ff] text-sm focus:border-[#00f0ff]/50 focus:outline-none"
              required
            />
          </div>

          {/* Extended description */}
          <div>
            <label className="block text-[11px] text-[#8888aa] uppercase tracking-wider mb-1">
              Extended description (optional)
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Add an optional extended description..."
              rows={3}
              className="w-full px-3 py-2 bg-[#16162a] border border-[#2a2a3a] rounded-md text-[#e0e0ff] text-sm placeholder-[#8888aa]/50 focus:border-[#00f0ff]/50 focus:outline-none resize-y"
            />
          </div>

          {/* Branch options */}
          <div className="space-y-2">
            <label
              onClick={() => setBranchMode("current")}
              className={`flex items-center gap-3 p-3 rounded-lg cursor-pointer border ${
                branchMode === "current"
                  ? "border-[#00f0ff]/30 bg-[#00f0ff]/5"
                  : "border-[#2a2a3a] bg-[#16162a]"
              }`}
            >
              <input
                type="radio"
                name="branch-mode"
                checked={branchMode === "current"}
                onChange={() => setBranchMode("current")}
                className="accent-[#00f0ff]"
              />
              <span className="text-sm text-[#e0e0ff]">
                Commit directly to{" "}
                <code className="px-1.5 py-0.5 bg-[#00f0ff]/10 text-[#00f0ff] rounded text-xs font-mono">
                  {branch}
                </code>
              </span>
            </label>

            <label
              onClick={() => setBranchMode("new")}
              className={`flex items-start gap-3 p-3 rounded-lg cursor-pointer border ${
                branchMode === "new"
                  ? "border-[#00f0ff]/30 bg-[#00f0ff]/5"
                  : "border-[#2a2a3a] bg-[#16162a]"
              }`}
            >
              <input
                type="radio"
                name="branch-mode"
                checked={branchMode === "new"}
                onChange={() => setBranchMode("new")}
                className="accent-[#00f0ff] mt-1"
              />
              <div className="flex-1">
                <span className="text-sm text-[#e0e0ff]">
                  Create a new branch and commit
                </span>
                {branchMode === "new" && (
                  <div className="mt-2 space-y-2">
                    <input
                      type="text"
                      value={newBranchName}
                      onChange={(e) => setNewBranchName(e.target.value)}
                      placeholder="patch-1"
                      className="w-full px-3 py-1.5 bg-[#0a0a14] border border-[#2a2a3a] rounded text-[#e0e0ff] text-xs font-mono focus:border-[#00f0ff]/50 focus:outline-none"
                    />
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={openPR}
                        onChange={(e) => setOpenPR(e.target.checked)}
                        className="accent-[#39ff14]"
                      />
                      <span className="text-xs text-[#8888aa]">
                        Open a pull request
                      </span>
                    </label>
                  </div>
                )}
              </div>
            </label>
          </div>

          {/* Error */}
          {error && (
            <p className="text-sm text-[#ff2d95]">{error}</p>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-[#2a2a3a]">
          <button
            onClick={onClose}
            className="px-4 py-1.5 text-sm text-[#8888aa] hover:text-[#e0e0ff] border border-[#2a2a3a] rounded-md"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={!message.trim() || committing}
            className="flex items-center gap-2 px-4 py-1.5 text-sm font-medium bg-[#39ff14]/15 border border-[#39ff14]/30 text-[#39ff14] rounded-md hover:bg-[#39ff14]/25 disabled:opacity-50"
          >
            {committing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <GitCommit className="w-3.5 h-3.5" />
            )}
            Commit changes
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/editor/commit-dialog.tsx
git commit -m "feat(editor): add commit dialog with branch creation and PR option"
```

---

## Chunk 4: Blob Page Integration

### Task 8: Blob Content Client Wrapper

**Files:**
- Create: `src/components/viewer/blob-content.tsx`

- [ ] **Step 1: Create the component**

```typescript
// src/components/viewer/blob-content.tsx
"use client";
import { useState } from "react";
import { Pencil, X, Loader2 } from "lucide-react";
import { CodeEditor } from "@/components/editor/code-editor";
import { CommitDialog } from "@/components/editor/commit-dialog";
import { BranchSelector } from "@/components/editor/branch-selector";
import { FileHeader } from "@/components/viewer/file-header";
import { CodeView } from "@/components/viewer/code-view";

interface BlobContentProps {
  owner: string;
  repo: string;
  branch: string;
  filePath: string;
  fileName: string;
  content: string; // decoded text
  sha: string;
  highlightedHtml: string;
  lineCount: number;
  size: number;
  language: string;
  downloadUrl: string | null;
  htmlUrl: string | null;
}

export function BlobContent({
  owner,
  repo,
  branch,
  filePath,
  fileName,
  content,
  sha,
  highlightedHtml,
  lineCount,
  size,
  language,
  downloadUrl,
  htmlUrl,
}: BlobContentProps) {
  const [editing, setEditing] = useState(false);
  const [editorValue, setEditorValue] = useState(content);
  const [showCommitDialog, setShowCommitDialog] = useState(false);

  const dirty = editorValue !== content;

  const handleCancel = () => {
    setEditing(false);
    setEditorValue(content);
  };

  return (
    <div>
      {/* Header bar with branch selector and edit controls */}
      <div className="flex items-center justify-between mb-2">
        <BranchSelector
          owner={owner}
          repo={repo}
          currentBranch={branch}
          filePath={filePath}
          viewType="blob"
        />

        {editing ? (
          <div className="flex items-center gap-2">
            {dirty && (
              <span className="flex items-center gap-1.5 text-xs text-[#ff6e27]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#ff6e27]" />
                Modified
              </span>
            )}
            <button
              onClick={handleCancel}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-[#ff2d95] border border-[#ff2d95]/30 rounded-md hover:bg-[#ff2d95]/10"
            >
              <X className="w-3 h-3" />
              Cancel
            </button>
            <button
              onClick={() => setShowCommitDialog(true)}
              disabled={!dirty}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#39ff14]/15 border border-[#39ff14]/30 text-[#39ff14] rounded-md hover:bg-[#39ff14]/25 disabled:opacity-50"
            >
              Commit changes...
            </button>
          </div>
        ) : (
          <button
            onClick={() => setEditing(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-[#8888aa] border border-[#2a2a3a] rounded-md hover:text-[#e0e0ff] hover:border-[#00f0ff]/30"
            title="Edit this file"
          >
            <Pencil className="w-3 h-3" />
            Edit
          </button>
        )}
      </div>

      {/* File header */}
      <FileHeader
        path={filePath}
        size={size}
        lineCount={lineCount}
        language={language}
        downloadUrl={downloadUrl}
        htmlUrl={htmlUrl}
        owner={owner}
        repo={repo}
        branch={branch}
      />

      {/* Content: Shiki read view or Monaco editor */}
      <div className="-mt-[1px]">
        {editing ? (
          <CodeEditor
            value={editorValue}
            fileName={fileName}
            onChange={setEditorValue}
          />
        ) : (
          <CodeView html={highlightedHtml} lineCount={lineCount} />
        )}
      </div>

      {/* Commit dialog */}
      {showCommitDialog && (
        <CommitDialog
          owner={owner}
          repo={repo}
          branch={branch}
          filePath={filePath}
          fileName={fileName}
          content={editorValue}
          sha={sha}
          onClose={() => setShowCommitDialog(false)}
          onSuccess={() => {
            setShowCommitDialog(false);
            setEditing(false);
          }}
        />
      )}
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/viewer/blob-content.tsx
git commit -m "feat(editor): add blob content wrapper with read/edit mode toggle"
```

---

### Task 9: Refactor Blob Page to Use BlobContent

**Files:**
- Modify: `src/app/(viewer)/[owner]/[repo]/blob/[[...path]]/page.tsx`

- [ ] **Step 1: Read the existing file**

Read `src/app/(viewer)/[owner]/[repo]/blob/[[...path]]/page.tsx` fully.

- [ ] **Step 2: Refactor the text file rendering section**

The server component currently renders `FileHeader` + `CodeView` for text files (lines 154-174). Replace that section with the `BlobContent` client component.

Add import at top:
```typescript
import { BlobContent } from "@/components/viewer/blob-content";
```

Replace the text file return block (the final `return` statement after the Shiki highlighting) with:

```typescript
  return (
    <div className="space-y-0">
      <Breadcrumbs owner={owner} repo={repo} branch={branch} path={filePath} type="blob" />
      <div className="mt-4">
        <BlobContent
          owner={owner}
          repo={repo}
          branch={branch}
          filePath={filePathStr}
          fileName={fileData.name}
          content={decoded}
          sha={fileData.sha}
          highlightedHtml={html}
          lineCount={lineCount}
          size={fileData.size}
          language={language}
          downloadUrl={fileData.download_url}
          htmlUrl={fileData.html_url}
        />
      </div>
    </div>
  );
```

Remove the now-unused imports: `FileHeader`, `CodeView` (they're imported by `BlobContent` instead). Keep `Download` if still used by the image/binary sections.

- [ ] **Step 3: Commit**

```bash
git add src/app/(viewer)/[owner]/[repo]/blob/[[...path]]/page.tsx
git commit -m "feat(editor): refactor blob page to use BlobContent with edit support"
```

---

## Chunk 5: FileTreeBrowser Integration & Verification

### Task 10: Add Branch Selector to FileTreeBrowser

**Files:**
- Modify: `src/components/github-viewer/FileTreeBrowser.tsx`

- [ ] **Step 1: Read the existing file**

Read `src/components/github-viewer/FileTreeBrowser.tsx` fully.

- [ ] **Step 2: Add branch selector**

Add import at top:
```typescript
import { BranchSelector } from "@/components/editor/branch-selector";
```

In the component's JSX return, add the `BranchSelector` above the file list (after any existing header, before the loading/error/content sections). The component currently has `owner` and `name` props.

Add at the top of the returned JSX:
```tsx
<div className="px-4 py-2 border-b border-[#2a2a3a]">
  <BranchSelector
    owner={owner}
    repo={name}
    currentBranch="main"
    viewType="tree"
  />
</div>
```

Note: The FileTreeBrowser doesn't currently track the active branch — it uses the repo's default branch. For this first pass, we hardcode "main" as the displayed branch. A future enhancement can read the actual default branch from repo data.

- [ ] **Step 3: Commit**

```bash
git add src/components/github-viewer/FileTreeBrowser.tsx
git commit -m "feat(editor): add branch selector to file tree browser"
```

---

### Task 11: Final Verification

- [ ] **Step 1: Type check**

Run: `npx tsc --noEmit`
Expected: No errors.

- [ ] **Step 2: Run existing tests**

Run: `npx vitest run`
Expected: All existing tests pass. No regressions.

- [ ] **Step 3: Manual end-to-end verification**

1. Navigate to a file in any repo → Shiki read-only view with "Edit" button and branch selector
2. Click branch selector → dropdown shows branches → selecting one navigates to file on that branch
3. Click "Edit" → Monaco editor appears with cyberpunk theme, "Cancel"/"Commit changes..." buttons, "Modified" indicator hidden
4. Make a change → "Modified" indicator appears in orange, "Commit changes..." button becomes enabled
5. Click "Cancel" → returns to Shiki view, changes discarded
6. Click "Edit" again, make a change, click "Commit changes..." → commit dialog opens
7. Commit dialog: message pre-filled with "Update filename", branch options work
8. Select "Create new branch" → branch name input and "Open PR" checkbox appear
9. Submit commit → file is committed, navigates to blob view on target branch
10. File tree browser shows branch selector at top

- [ ] **Step 4: Final commit if any fixes needed**

```bash
git add -A
git commit -m "fix(editor): address verification issues"
```
