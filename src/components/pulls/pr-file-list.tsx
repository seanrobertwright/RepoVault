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
      return <FilePlus className="w-4 h-4 text-chart-5" />;
    case "modified":
    case "changed":
      return <FileEdit className="w-4 h-4 text-destructive" />;
    case "removed":
      return <FileX className="w-4 h-4 text-destructive" />;
    case "renamed":
      return <FileSymlink className="w-4 h-4 text-primary" />;
    default:
      return <FileEdit className="w-4 h-4 text-muted-foreground" />;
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
    <div className="bg-card border border-border rounded-xl overflow-hidden">
      {/* Summary bar */}
      <div className="px-4 py-3 border-b border-border flex items-center gap-3 text-sm">
        <span className="text-foreground font-medium">
          {files.length} file{files.length !== 1 ? "s" : ""} changed
        </span>
        <span className="text-chart-5">+{totalAdditions}</span>
        <span className="text-destructive">-{totalDeletions}</span>
      </div>

      {/* File rows */}
      <div className="divide-y divide-border/50">
        {files.map((file) => (
          <button
            key={file.filename}
            onClick={() => scrollToFile(file.filename)}
            className="w-full flex items-center gap-2 px-4 py-2 hover:bg-secondary transition-colors text-left"
          >
            {statusIcon(file.status)}
            <span className="text-sm text-foreground font-mono flex-1 truncate">
              {file.filename}
            </span>
            <span className="text-xs text-chart-5 tabular-nums">
              +{file.additions}
            </span>
            <span className="text-xs text-destructive tabular-nums">
              -{file.deletions}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
