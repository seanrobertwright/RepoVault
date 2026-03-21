"use client";
import { useState } from "react";
import { Pencil, X } from "lucide-react";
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
