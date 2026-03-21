"use client";

import { useState } from "react";
import { parseDiff, Diff, Hunk } from "react-diff-view";
import type { ViewType } from "react-diff-view";
import "react-diff-view/style/index.css";
import { ChevronDown, ChevronRight, FileCode } from "lucide-react";
import { AIReviewPanel } from "@/components/ai/ai-review-panel";
interface PRFile {
  sha: string;
  filename: string;
  status: string;
  additions: number;
  deletions: number;
  changes: number;
  patch?: string;
}

interface PRDiffViewerProps {
  files: PRFile[];
}

function FileDiffSection({ file, viewType }: { file: PRFile; viewType: ViewType }) {
  const [collapsed, setCollapsed] = useState(false);

  if (!file.patch) {
    return (
      <div id={`diff-${file.filename}`} className="border border-[#2a2a3a] rounded-xl mb-4 overflow-hidden">
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="w-full flex items-center gap-2 px-4 py-3 bg-[#16162a] hover:bg-[#12121f] transition-colors text-left"
        >
          {collapsed ? (
            <ChevronRight className="w-4 h-4 text-[#8888aa]" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#8888aa]" />
          )}
          <FileCode className="w-4 h-4 text-[#00f0ff]" />
          <span className="text-sm text-[#e0e0ff] font-mono flex-1 truncate">
            {file.filename}
          </span>
        </button>
        {!collapsed && (
          <div className="px-4 py-3 text-sm text-[#8888aa] italic">
            Binary file
          </div>
        )}
      </div>
    );
  }

  const diffText = `diff --git a/${file.filename} b/${file.filename}\n--- a/${file.filename}\n+++ b/${file.filename}\n${file.patch}`;

  let parsedFiles;
  try {
    parsedFiles = parseDiff(diffText, { nearbySequences: "zip" });
  } catch {
    return (
      <div id={`diff-${file.filename}`} className="border border-[#2a2a3a] rounded-xl mb-4 p-4 text-sm text-[#8888aa]">
        Could not parse diff for {file.filename}
      </div>
    );
  }

  const parsedFile = parsedFiles[0];
  if (!parsedFile) return null;

  return (
    <div id={`diff-${file.filename}`} className="border border-[#2a2a3a] rounded-xl mb-4 overflow-hidden">
      <button
        onClick={() => setCollapsed(!collapsed)}
        className="w-full flex items-center gap-2 px-4 py-3 bg-[#16162a] hover:bg-[#12121f] transition-colors text-left"
      >
        {collapsed ? (
          <ChevronRight className="w-4 h-4 text-[#8888aa]" />
        ) : (
          <ChevronDown className="w-4 h-4 text-[#8888aa]" />
        )}
        <FileCode className="w-4 h-4 text-[#00f0ff]" />
        <span className="text-sm text-[#e0e0ff] font-mono flex-1 truncate">
          {file.filename}
        </span>
        <span className="text-xs text-[#39ff14]">+{file.additions}</span>
        <span className="text-xs text-[#ff2d95]">-{file.deletions}</span>
      </button>

      {!collapsed && (
        <>
          <div className="cyberpunk-diff overflow-x-auto">
            <Diff
              viewType={viewType}
              diffType={parsedFile.type}
              hunks={parsedFile.hunks}
            >
              {(hunks) => hunks.map((hunk) => (
                <Hunk key={hunk.content} hunk={hunk} />
              ))}
            </Diff>
          </div>
          {file.patch && (
            <div className="px-4 py-2 border-t border-[#2a2a3a]">
              <AIReviewPanel filename={file.filename} diff={file.patch} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function PRDiffViewer({ files }: PRDiffViewerProps) {
  const [viewType, setViewType] = useState<ViewType>("unified");

  if (files.length === 0) {
    return (
      <div className="text-center py-8 text-sm text-[#8888aa]">
        No file changes
      </div>
    );
  }

  return (
    <div>
      {/* View toggle */}
      <div className="flex items-center gap-2 mb-4">
        <button
          onClick={() => setViewType("unified")}
          className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all ${
            viewType === "unified"
              ? "bg-[#00f0ff]/15 border border-[#00f0ff]/30 text-[#00f0ff]"
              : "bg-[#16162a] border border-[#2a2a3a] text-[#8888aa] hover:text-[#e0e0ff]"
          }`}
        >
          Unified
        </button>
        <button
          onClick={() => setViewType("split")}
          className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all ${
            viewType === "split"
              ? "bg-[#00f0ff]/15 border border-[#00f0ff]/30 text-[#00f0ff]"
              : "bg-[#16162a] border border-[#2a2a3a] text-[#8888aa] hover:text-[#e0e0ff]"
          }`}
        >
          Split
        </button>
      </div>

      {/* Diff files */}
      {files.map((file) => (
        <FileDiffSection key={file.filename} file={file} viewType={viewType} />
      ))}

      {/* Cyberpunk theme overrides */}
      <style jsx global>{`
        .cyberpunk-diff .diff-line {
          font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, monospace;
          font-size: 12px;
        }
        .cyberpunk-diff .diff {
          background: #0a0a14;
          color: #e0e0ff;
        }
        .cyberpunk-diff .diff-gutter {
          background: #12121f;
          color: #8888aa;
          border-right: 1px solid #2a2a3a;
        }
        .cyberpunk-diff .diff-gutter-insert {
          background: rgba(57, 255, 20, 0.1);
          color: #39ff14;
        }
        .cyberpunk-diff .diff-gutter-delete {
          background: rgba(255, 45, 149, 0.1);
          color: #ff2d95;
        }
        .cyberpunk-diff .diff-code-insert {
          background: rgba(57, 255, 20, 0.05);
        }
        .cyberpunk-diff .diff-code-delete {
          background: rgba(255, 45, 149, 0.05);
        }
        .cyberpunk-diff .diff-code-insert .diff-code-edit {
          background: rgba(57, 255, 20, 0.2);
        }
        .cyberpunk-diff .diff-code-delete .diff-code-edit {
          background: rgba(255, 45, 149, 0.2);
        }
        .cyberpunk-diff table.diff {
          border-collapse: collapse;
          width: 100%;
        }
        .cyberpunk-diff table.diff td {
          padding: 0 8px;
          line-height: 20px;
          vertical-align: top;
        }
      `}</style>
    </div>
  );
}
