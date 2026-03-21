"use client";

import { FilePlus, FileEdit, FileX, FileSymlink } from "lucide-react";
interface PRFile {
  sha: string;
  filename: string;
  status: string;
  additions: number;
  deletions: number;
  changes: number;
  patch?: string;
}

interface PRFileListProps {
  files: PRFile[];
}

function statusIcon(status: string) {
  switch (status) {
    case "added":
      return <FilePlus className="w-4 h-4 text-[#39ff14]" />;
    case "modified":
    case "changed":
      return <FileEdit className="w-4 h-4 text-[#ff6e27]" />;
    case "removed":
      return <FileX className="w-4 h-4 text-[#ff2d95]" />;
    case "renamed":
      return <FileSymlink className="w-4 h-4 text-[#00f0ff]" />;
    default:
      return <FileEdit className="w-4 h-4 text-[#8888aa]" />;
  }
}

export function PRFileList({ files }: PRFileListProps) {
  const totalAdditions = files.reduce((sum, f) => sum + f.additions, 0);
  const totalDeletions = files.reduce((sum, f) => sum + f.deletions, 0);

  const scrollToFile = (filename: string) => {
    const el = document.getElementById(`diff-${filename}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <div className="bg-[#16162a] border border-[#2a2a3a] rounded-xl overflow-hidden">
      {/* Summary bar */}
      <div className="px-4 py-3 border-b border-[#2a2a3a] flex items-center gap-3 text-sm">
        <span className="text-[#e0e0ff] font-medium">
          {files.length} file{files.length !== 1 ? "s" : ""} changed
        </span>
        <span className="text-[#39ff14]">+{totalAdditions}</span>
        <span className="text-[#ff2d95]">-{totalDeletions}</span>
      </div>

      {/* File rows */}
      <div className="divide-y divide-[#2a2a3a]/50">
        {files.map((file) => (
          <button
            key={file.filename}
            onClick={() => scrollToFile(file.filename)}
            className="w-full flex items-center gap-2 px-4 py-2 hover:bg-[#12121f] transition-colors text-left"
          >
            {statusIcon(file.status)}
            <span className="text-sm text-[#e0e0ff] font-mono flex-1 truncate">
              {file.filename}
            </span>
            <span className="text-xs text-[#39ff14] tabular-nums">
              +{file.additions}
            </span>
            <span className="text-xs text-[#ff2d95] tabular-nums">
              -{file.deletions}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
