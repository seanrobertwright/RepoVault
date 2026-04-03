# Phase 3b: Code Editing Completion — Implementation Plan

> **For agentic workers:** REQUIRED: Use lril-superpowers:subagent-driven-development (if subagents available) or lril-superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Complete the code editing experience with file creation, deletion, diff view, Ctrl+S shortcut, and unsaved changes warning.

**Architecture:** Adds DELETE method to the existing contents API route. Extends the Monaco wrapper with a DiffEditor export. Enhances the BlobContent wrapper with diff toggle, keyboard shortcut, and beforeunload warning. Two new dialog components handle file creation and deletion. FileTreeBrowser gets "New file" and delete buttons.

**Tech Stack:** Next.js App Router, @monaco-editor/react (DiffEditor), Octokit REST API, React Query, lucide-react, Tailwind CSS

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
| `src/hooks/use-file-editor.ts` | Add useDeleteFile hook |
| `src/components/editor/code-editor.tsx` | Add CodeDiffEditor export |
| `src/components/viewer/blob-content.tsx` | Add diff toggle, Ctrl+S, beforeunload |
| `src/components/github-viewer/FileTreeBrowser.tsx` | Add "New file" button, delete on files |

---

## Chunk 1: API & Hooks

### Task 1: Add DELETE to Contents API Route

**Files:**
- Modify: `src/app/api/github/repos/contents/route.ts`

- [ ] **Step 1: Add DELETE export after the existing PUT export**

Append this to the end of the file:

```typescript
export const DELETE = withGitHubSession(async (req, octokit) => {
  const { owner, repo, path, sha, message, branch } = await req.json();

  if (!owner || !repo || !path || !sha || !message) {
    return NextResponse.json(
      { error: "owner, repo, path, sha, and message are required" },
      { status: 400 }
    );
  }

  const params: {
    owner: string;
    repo: string;
    path: string;
    message: string;
    sha: string;
    branch?: string;
  } = { owner, repo, path, message, sha };

  if (branch) params.branch = branch;

  const { data } = await octokit.rest.repos.deleteFile(params);

  return NextResponse.json({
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
git commit -m "feat(editor): add DELETE method to contents API route"
```

---

### Task 2: Add useDeleteFile Hook

**Files:**
- Modify: `src/hooks/use-file-editor.ts`

- [ ] **Step 1: Append useDeleteFile after the existing useCreateBranch export**

```typescript
export function useDeleteFile() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: {
      owner: string;
      repo: string;
      path: string;
      sha: string;
      message: string;
      branch?: string;
    }) => {
      const res = await fetch("/api/github/repos/contents", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to delete file");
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
git commit -m "feat(editor): add useDeleteFile hook"
```

---

## Chunk 2: Diff Editor

### Task 3: Add CodeDiffEditor to code-editor.tsx

**Files:**
- Modify: `src/components/editor/code-editor.tsx`

- [ ] **Step 1: Add DiffEditor dynamic import after the existing MonacoEditor import**

After the existing `const MonacoEditor = dynamic(...)` block (line 12), add:

```typescript
const MonacoDiffEditor = dynamic(
  () => import("@monaco-editor/react").then((mod) => mod.DiffEditor),
  {
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center h-[400px] bg-[#0a0a14]">
        <Loader2 className="w-5 h-5 text-[#00f0ff] animate-spin" />
      </div>
    ),
  }
);
```

- [ ] **Step 2: Add CodeDiffEditor component at the end of the file**

After the existing `CodeEditor` component, append:

```typescript
interface CodeDiffEditorProps {
  original: string;
  modified: string;
  fileName: string;
}

export function CodeDiffEditor({ original, modified, fileName }: CodeDiffEditorProps) {
  const language = getLanguageFromFileName(fileName);

  return (
    <div className="border border-[#2a2a3a] rounded-b-lg overflow-hidden">
      <MonacoDiffEditor
        height="500px"
        language={language}
        original={original}
        modified={modified}
        theme="vs-dark"
        options={{
          readOnly: true,
          minimap: { enabled: false },
          fontSize: 13,
          fontFamily: "'SF Mono', 'Fira Code', 'Cascadia Code', monospace",
          scrollBeyondLastLine: false,
          renderSideBySide: true,
          padding: { top: 12 },
        }}
        beforeMount={(monaco) => {
          // Reuse the same cyberpunk theme — define it if not already defined
          try {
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
                "editorLineNumber.foreground": "#555570",
                "editorLineNumber.activeForeground": "#00f0ff",
                "editorCursor.foreground": "#00f0ff",
                "editorWhitespace.foreground": "#2a2a3a",
              },
            });
          } catch {
            // Theme already defined
          }
        }}
        onMount={(_editor, monaco) => {
          monaco.editor.setTheme("cyberpunk");
        }}
      />
    </div>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add src/components/editor/code-editor.tsx
git commit -m "feat(editor): add CodeDiffEditor component for side-by-side diff view"
```

---

## Chunk 3: BlobContent Enhancements

### Task 4: Add Diff Toggle, Ctrl+S, and Beforeunload to BlobContent

**Files:**
- Modify: `src/components/viewer/blob-content.tsx`

- [ ] **Step 1: Add imports**

Add to the import block:
```typescript
import { useEffect, useCallback } from "react";
import { Pencil, X, GitCompare } from "lucide-react";
import { CodeDiffEditor } from "@/components/editor/code-editor";
```

Update the existing `useState` import to include `useEffect` and `useCallback` from React (the file already imports `useState` from "react"). Also replace the `lucide-react` import to include `GitCompare`.

- [ ] **Step 2: Add state and effects**

Inside the `BlobContent` component, after the existing state declarations, add:

```typescript
const [showDiff, setShowDiff] = useState(false);

// Ctrl+S / Cmd+S opens commit dialog
useEffect(() => {
  if (!editing) return;

  const handleKeyDown = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "s") {
      e.preventDefault();
      if (dirty) {
        setShowCommitDialog(true);
      }
    }
  };

  window.addEventListener("keydown", handleKeyDown);
  return () => window.removeEventListener("keydown", handleKeyDown);
}, [editing, dirty]);

// Unsaved changes warning
useEffect(() => {
  if (!editing || !dirty) return;

  const handleBeforeUnload = (e: BeforeUnloadEvent) => {
    e.preventDefault();
  };

  window.addEventListener("beforeunload", handleBeforeUnload);
  return () => window.removeEventListener("beforeunload", handleBeforeUnload);
}, [editing, dirty]);
```

- [ ] **Step 3: Add diff toggle button to the edit toolbar**

In the `editing` toolbar section (the div with Cancel and Commit buttons), add a diff toggle button after the dirty indicator and before the Cancel button:

```typescript
{dirty && (
  <button
    onClick={() => setShowDiff(!showDiff)}
    className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md border ${
      showDiff
        ? "bg-[#b44dff]/15 border-[#b44dff]/30 text-[#b44dff]"
        : "border-[#2a2a3a] text-[#8888aa] hover:text-[#e0e0ff] hover:border-[#b44dff]/30"
    }`}
  >
    <GitCompare className="w-3 h-3" />
    Diff
  </button>
)}
```

- [ ] **Step 4: Update the content rendering section**

Replace the content area (the div with `-mt-[1px]` that renders CodeEditor or CodeView) with:

```typescript
<div className="-mt-[1px]">
  {editing ? (
    showDiff && dirty ? (
      <CodeDiffEditor
        original={content}
        modified={editorValue}
        fileName={fileName}
      />
    ) : (
      <CodeEditor
        value={editorValue}
        fileName={fileName}
        onChange={setEditorValue}
      />
    )
  ) : (
    <CodeView html={highlightedHtml} lineCount={lineCount} />
  )}
</div>
```

- [ ] **Step 5: Reset showDiff when cancelling**

Update `handleCancel` to also reset diff:
```typescript
const handleCancel = () => {
  setEditing(false);
  setEditorValue(content);
  setShowDiff(false);
};
```

- [ ] **Step 6: Commit**

```bash
git add src/components/viewer/blob-content.tsx
git commit -m "feat(editor): add diff view toggle, Ctrl+S shortcut, and unsaved changes warning"
```

---

## Chunk 4: File Dialogs

### Task 5: Create File Dialog

**Files:**
- Create: `src/components/editor/create-file-dialog.tsx`

- [ ] **Step 1: Create the component**

```typescript
// src/components/editor/create-file-dialog.tsx
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { X, Loader2, FilePlus } from "lucide-react";
import { useCommitFile, useCreateBranch } from "@/hooks/use-file-editor";

interface CreateFileDialogProps {
  owner: string;
  repo: string;
  branch: string;
  currentPath?: string; // pre-fill directory path
  onClose: () => void;
}

export function CreateFileDialog({
  owner, repo, branch, currentPath = "", onClose,
}: CreateFileDialogProps) {
  const router = useRouter();
  const commitFile = useCommitFile();
  const createBranch = useCreateBranch();

  const [filePath, setFilePath] = useState(
    currentPath ? `${currentPath}/` : ""
  );
  const [message, setMessage] = useState("");
  const [branchMode, setBranchMode] = useState<"current" | "new">("current");
  const [newBranchName, setNewBranchName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [committing, setCommitting] = useState(false);

  const fileName = filePath.split("/").pop() || "";
  const defaultMessage = fileName ? `Create ${fileName}` : "Create new file";

  const handleSubmit = async () => {
    if (!filePath.trim()) {
      setError("File path is required");
      return;
    }

    setError(null);
    setCommitting(true);

    const commitMessage = message.trim() || defaultMessage;
    // Empty file content encoded as base64
    const base64Content = btoa("");

    try {
      let targetBranch = branch;

      if (branchMode === "new") {
        if (!newBranchName.trim()) {
          setError("Branch name is required");
          setCommitting(false);
          return;
        }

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
          owner, repo,
          branch: newBranchName.trim(),
          sha: currentBranchData.commit?.sha || currentBranchData.sha,
        });

        targetBranch = newBranchName.trim();
      }

      await commitFile.mutateAsync({
        owner, repo,
        path: filePath.trim(),
        content: base64Content,
        message: commitMessage,
        branch: targetBranch,
        // No sha — this is a new file
      });

      onClose();
      router.push(`/${owner}/${repo}/blob/${targetBranch}/${filePath.trim()}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create file");
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />

      <div className="relative w-[480px] bg-[#12121f] border border-[#2a2a3a] rounded-xl overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#2a2a3a]">
          <h3 className="text-sm font-semibold text-[#e0e0ff]">Create new file</h3>
          <button onClick={onClose} className="text-[#8888aa] hover:text-[#e0e0ff]">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-4">
          <div>
            <label className="block text-[11px] text-[#8888aa] uppercase tracking-wider mb-1">
              File path
            </label>
            <input
              type="text"
              value={filePath}
              onChange={(e) => setFilePath(e.target.value)}
              placeholder="src/lib/new-file.ts"
              className="w-full px-3 py-2 bg-[#16162a] border border-[#2a2a3a] rounded-md text-[#e0e0ff] text-sm font-mono focus:border-[#00f0ff]/50 focus:outline-none"
              autoFocus
            />
          </div>

          <div>
            <label className="block text-[11px] text-[#8888aa] uppercase tracking-wider mb-1">
              Commit message (optional)
            </label>
            <input
              type="text"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={defaultMessage}
              className="w-full px-3 py-2 bg-[#16162a] border border-[#2a2a3a] rounded-md text-[#e0e0ff] text-sm focus:border-[#00f0ff]/50 focus:outline-none"
            />
          </div>

          <div className="space-y-2">
            <label
              onClick={() => setBranchMode("current")}
              className={`flex items-center gap-3 p-3 rounded-lg cursor-pointer border ${
                branchMode === "current" ? "border-[#00f0ff]/30 bg-[#00f0ff]/5" : "border-[#2a2a3a] bg-[#16162a]"
              }`}
            >
              <input type="radio" name="create-branch" checked={branchMode === "current"}
                onChange={() => setBranchMode("current")} className="accent-[#00f0ff]" />
              <span className="text-sm text-[#e0e0ff]">
                Create on <code className="px-1.5 py-0.5 bg-[#00f0ff]/10 text-[#00f0ff] rounded text-xs font-mono">{branch}</code>
              </span>
            </label>

            <label
              onClick={() => setBranchMode("new")}
              className={`flex items-start gap-3 p-3 rounded-lg cursor-pointer border ${
                branchMode === "new" ? "border-[#00f0ff]/30 bg-[#00f0ff]/5" : "border-[#2a2a3a] bg-[#16162a]"
              }`}
            >
              <input type="radio" name="create-branch" checked={branchMode === "new"}
                onChange={() => setBranchMode("new")} className="accent-[#00f0ff] mt-1" />
              <div className="flex-1">
                <span className="text-sm text-[#e0e0ff]">Create on a new branch</span>
                {branchMode === "new" && (
                  <input type="text" value={newBranchName} onChange={(e) => setNewBranchName(e.target.value)}
                    placeholder="patch-1"
                    className="mt-2 w-full px-3 py-1.5 bg-[#0a0a14] border border-[#2a2a3a] rounded text-[#e0e0ff] text-xs font-mono focus:border-[#00f0ff]/50 focus:outline-none" />
                )}
              </div>
            </label>
          </div>

          {error && <p className="text-sm text-[#ff2d95]">{error}</p>}
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-[#2a2a3a]">
          <button onClick={onClose}
            className="px-4 py-1.5 text-sm text-[#8888aa] hover:text-[#e0e0ff] border border-[#2a2a3a] rounded-md">
            Cancel
          </button>
          <button onClick={handleSubmit} disabled={!filePath.trim() || committing}
            className="flex items-center gap-2 px-4 py-1.5 text-sm font-medium bg-[#39ff14]/15 border border-[#39ff14]/30 text-[#39ff14] rounded-md hover:bg-[#39ff14]/25 disabled:opacity-50">
            {committing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FilePlus className="w-3.5 h-3.5" />}
            Create file
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/editor/create-file-dialog.tsx
git commit -m "feat(editor): add create file dialog"
```

---

### Task 6: Delete File Dialog

**Files:**
- Create: `src/components/editor/delete-file-dialog.tsx`

- [ ] **Step 1: Create the component**

```typescript
// src/components/editor/delete-file-dialog.tsx
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { X, Loader2, Trash2, AlertTriangle } from "lucide-react";
import { useDeleteFile } from "@/hooks/use-file-editor";

interface DeleteFileDialogProps {
  owner: string;
  repo: string;
  branch: string;
  filePath: string;
  fileName: string;
  sha: string;
  onClose: () => void;
}

export function DeleteFileDialog({
  owner, repo, branch, filePath, fileName, sha, onClose,
}: DeleteFileDialogProps) {
  const router = useRouter();
  const deleteFile = useDeleteFile();

  const [message, setMessage] = useState(`Delete ${fileName}`);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const handleDelete = async () => {
    if (!message.trim()) return;

    setError(null);
    setDeleting(true);

    try {
      await deleteFile.mutateAsync({
        owner, repo, path: filePath, sha, message: message.trim(), branch,
      });

      onClose();
      // Navigate to parent directory
      const parentPath = filePath.includes("/")
        ? filePath.substring(0, filePath.lastIndexOf("/"))
        : "";
      router.push(
        parentPath
          ? `/${owner}/${repo}/tree/${branch}/${parentPath}`
          : `/${owner}/${repo}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete file");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />

      <div className="relative w-[440px] bg-[#12121f] border border-[#2a2a3a] rounded-xl overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#2a2a3a]">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-[#ff2d95]" />
            <h3 className="text-sm font-semibold text-[#e0e0ff]">Delete file</h3>
          </div>
          <button onClick={onClose} className="text-[#8888aa] hover:text-[#e0e0ff]">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-4">
          <p className="text-sm text-[#8888aa]">
            Are you sure you want to delete{" "}
            <code className="px-1.5 py-0.5 bg-[#ff2d95]/10 text-[#ff2d95] rounded text-xs font-mono">
              {filePath}
            </code>
            ? This action cannot be undone.
          </p>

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

          {error && <p className="text-sm text-[#ff2d95]">{error}</p>}
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-[#2a2a3a]">
          <button onClick={onClose}
            className="px-4 py-1.5 text-sm text-[#8888aa] hover:text-[#e0e0ff] border border-[#2a2a3a] rounded-md">
            Cancel
          </button>
          <button onClick={handleDelete} disabled={!message.trim() || deleting}
            className="flex items-center gap-2 px-4 py-1.5 text-sm font-medium bg-[#ff2d95]/15 border border-[#ff2d95]/30 text-[#ff2d95] rounded-md hover:bg-[#ff2d95]/25 disabled:opacity-50">
            {deleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
            Delete file
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/editor/delete-file-dialog.tsx
git commit -m "feat(editor): add delete file confirmation dialog"
```

---

## Chunk 5: FileTreeBrowser Integration & Verification

### Task 7: Add New File and Delete Buttons to FileTreeBrowser

**Files:**
- Modify: `src/components/github-viewer/FileTreeBrowser.tsx`

- [ ] **Step 1: Read the existing file**

Read `src/components/github-viewer/FileTreeBrowser.tsx` fully.

- [ ] **Step 2: Add imports**

Add at the top with other imports:
```typescript
import { Trash2, FilePlus } from "lucide-react";
import { CreateFileDialog } from "@/components/editor/create-file-dialog";
import { DeleteFileDialog } from "@/components/editor/delete-file-dialog";
```

- [ ] **Step 3: Add state for dialogs**

Inside the component, after existing state declarations, add:
```typescript
const [showCreateFile, setShowCreateFile] = useState(false);
const [deleteTarget, setDeleteTarget] = useState<{ path: string; name: string; sha: string } | null>(null);
```

- [ ] **Step 4: Add "New file" button next to the branch selector**

Find the branch selector div that was added in Phase 3a. Add a "New file" button next to it:
```tsx
<div className="px-4 py-2 border-b border-[#2a2a3a] flex items-center justify-between">
  <BranchSelector owner={owner} repo={name} currentBranch="main" viewType="tree" />
  <button
    onClick={() => setShowCreateFile(true)}
    className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-[#39ff14] border border-[#39ff14]/30 rounded-md hover:bg-[#39ff14]/10"
  >
    <FilePlus className="w-3 h-3" />
    New file
  </button>
</div>
```

- [ ] **Step 5: Add delete button on file rows**

Find where file items are rendered (the file row click handler). Add a delete button that shows on hover. For each file item (not directories), add a Trash2 icon button:

```tsx
{item.type === "file" && (
  <button
    onClick={(e) => {
      e.stopPropagation();
      setDeleteTarget({ path: item.path, name: item.name, sha: "" });
    }}
    className="opacity-0 group-hover:opacity-100 p-1 text-[#8888aa] hover:text-[#ff2d95] transition-all"
    title="Delete file"
  >
    <Trash2 className="w-3 h-3" />
  </button>
)}
```

Note: The file tree items don't have SHA info readily available. The delete dialog will need to fetch it, or we can set SHA to empty and let the API call fail gracefully. For a simple first pass, the delete button can navigate to the blob page where delete is available with full context. Alternatively, add `sha` to the FileItem interface if the API returns it.

For simplicity, skip the delete button on the tree for now — file deletion is more naturally done from the blob page where we have the file's SHA. Instead, add a delete button to the `blob-content.tsx` component.

- [ ] **Step 6: Add dialogs at the bottom of the component's JSX**

```tsx
{showCreateFile && (
  <CreateFileDialog
    owner={owner}
    repo={name}
    branch="main"
    currentPath={currentPath}
    onClose={() => setShowCreateFile(false)}
  />
)}
```

- [ ] **Step 7: Commit**

```bash
git add src/components/github-viewer/FileTreeBrowser.tsx
git commit -m "feat(editor): add new file button to file tree browser"
```

---

### Task 8: Add Delete Button to BlobContent

**Files:**
- Modify: `src/components/viewer/blob-content.tsx`

- [ ] **Step 1: Add imports**

Add to imports:
```typescript
import { Trash2 } from "lucide-react";
import { DeleteFileDialog } from "@/components/editor/delete-file-dialog";
```

- [ ] **Step 2: Add state**

Add after existing state:
```typescript
const [showDeleteDialog, setShowDeleteDialog] = useState(false);
```

- [ ] **Step 3: Add delete button in read mode toolbar**

In the non-editing toolbar (where the "Edit" button is), add a delete button next to it:

```typescript
) : (
  <div className="flex items-center gap-2">
    <button
      onClick={() => setEditing(true)}
      className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-[#8888aa] border border-[#2a2a3a] rounded-md hover:text-[#e0e0ff] hover:border-[#00f0ff]/30"
      title="Edit this file"
    >
      <Pencil className="w-3 h-3" />
      Edit
    </button>
    <button
      onClick={() => setShowDeleteDialog(true)}
      className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-[#8888aa] border border-[#2a2a3a] rounded-md hover:text-[#ff2d95] hover:border-[#ff2d95]/30"
      title="Delete this file"
    >
      <Trash2 className="w-3 h-3" />
    </button>
  </div>
)}
```

- [ ] **Step 4: Add delete dialog**

After the commit dialog, add:
```typescript
{showDeleteDialog && (
  <DeleteFileDialog
    owner={owner}
    repo={repo}
    branch={branch}
    filePath={filePath}
    fileName={fileName}
    sha={sha}
    onClose={() => setShowDeleteDialog(false)}
  />
)}
```

- [ ] **Step 5: Commit**

```bash
git add src/components/viewer/blob-content.tsx
git commit -m "feat(editor): add delete button to blob content view"
```

---

### Task 9: Final Verification

- [ ] **Step 1: Type check**

Run: `npx tsc --noEmit`
Expected: No errors.

- [ ] **Step 2: Run existing tests**

Run: `npx vitest run`
Expected: All existing tests pass.

- [ ] **Step 3: Manual verification**

1. Open a file → see Edit and Delete (trash) buttons + branch selector
2. Click Edit → Monaco editor with Diff toggle button (disabled until dirty)
3. Make a change → "Modified" indicator, Diff button enabled
4. Click Diff → side-by-side diff view showing original vs modified
5. Press Ctrl+S → commit dialog opens
6. Try navigating away (close tab) → browser warns about unsaved changes
7. Cancel editing → returns to read view, diff resets
8. Click Delete (trash) → confirmation dialog with commit message
9. File tree → "New file" button → create file dialog
10. Create file dialog: enter path, commit → new file created, navigates to it

- [ ] **Step 4: Final commit if any fixes needed**

```bash
git add -A
git commit -m "fix(editor): address verification issues"
```
