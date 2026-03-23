"use client";
import { useState, useEffect } from "react";
import { Pencil, X, GitCompare, Trash2 } from "lucide-react";
import { CodeEditor, CodeDiffEditor } from "@/components/editor/code-editor";
import { CommitDialog } from "@/components/editor/commit-dialog";
import { DeleteFileDialog } from "@/components/editor/delete-file-dialog";
import { BranchSelector } from "@/components/editor/branch-selector";
import { FileHeader } from "@/components/viewer/file-header";
import { CodeView } from "@/components/viewer/code-view";

interface BlobContentProps {
  owner: string;
  repo: string;
  branch: string;
  filePath: string;
  fileName: string;
  content: string;
  sha: string;
  highlightedHtml: string;
  lineCount: number;
  size: number;
  language: string;
  downloadUrl: string | null;
  htmlUrl: string | null;
}

export function BlobContent({
  owner, repo, branch, filePath, fileName, content, sha,
  highlightedHtml, lineCount, size, language, downloadUrl, htmlUrl,
}: BlobContentProps) {
  const [editing, setEditing] = useState(false);
  const [editorValue, setEditorValue] = useState(content);
  const [showCommitDialog, setShowCommitDialog] = useState(false);
  const [showDiff, setShowDiff] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);

  const dirty = editorValue !== content;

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

  const handleCancel = () => {
    setEditing(false);
    setEditorValue(content);
    setShowDiff(false);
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
              <span className="flex items-center gap-1.5 text-xs text-destructive">
                <span className="w-1.5 h-1.5 rounded-full bg-destructive" />
                Modified
              </span>
            )}
            {dirty && (
              <button
                onClick={() => setShowDiff(!showDiff)}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md border ${
                  showDiff
                    ? "bg-ring//15 border-ring/30 text-ring"
                    : "border-border text-muted-foreground hover:text-foreground hover:border-ring/30"
                }`}
              >
                <GitCompare className="w-3 h-3" />
                Diff
              </button>
            )}
            <button
              onClick={handleCancel}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-destructive border border-destructive/30 rounded-md hover:bg-destructive//10"
            >
              <X className="w-3 h-3" />
              Cancel
            </button>
            <button
              onClick={() => setShowCommitDialog(true)}
              disabled={!dirty}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-chart-5//15 border border-chart-5/30 text-chart-5 rounded-md hover:bg-chart-5//25 disabled:opacity-50"
            >
              Commit changes...
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <button
              onClick={() => setEditing(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-muted-foreground border border-border rounded-md hover:text-foreground hover:border-primary/30"
              title="Edit this file"
            >
              <Pencil className="w-3 h-3" />
              Edit
            </button>
            <button
              onClick={() => setShowDeleteDialog(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-muted-foreground border border-border rounded-md hover:text-destructive hover:border-destructive/30"
              title="Delete this file"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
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

      {/* Delete dialog */}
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
    </div>
  );
}
