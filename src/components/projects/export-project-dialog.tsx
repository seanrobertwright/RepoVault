"use client";

import { useState } from "react";
import { FileText, Braces, X, Loader2 } from "lucide-react";
import type { ProjectExport } from "@/generated/api-types";

interface ExportProjectDialogProps {
  projectId: string;
  projectName: string;
  onClose: () => void;
}

export function ExportProjectDialog({
  projectId,
  projectName,
  onClose,
}: ExportProjectDialogProps) {
  const [loading, setLoading] = useState<"markdown" | "json" | null>(null);

  const handleExport = async (format: "markdown" | "json") => {
    setLoading(format);
    try {
      const res = await fetch(
        `/api/projects/${projectId}/export?format=${format}`
      );
      if (!res.ok) throw new Error("Export failed");

      const ext = format === "markdown" ? "md" : "json";
      const safeName = projectName.replace(/[^a-zA-Z0-9-_ ]/g, "_");

      let blob: Blob;
      if (format === "json") {
        const data: ProjectExport = await res.json();
        blob = new Blob([JSON.stringify(data, null, 2)], {
          type: "application/json",
        });
      } else {
        const text = await res.text();
        blob = new Blob([text], { type: "text/markdown" });
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${safeName}.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      onClose();
    } catch {
      // stay open on error
    } finally {
      setLoading(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="bg-card border border-ring/30 rounded-xl shadow-[var(--glow-muted)] w-full max-w-sm mx-4">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-ring/10">
          <h2 className="text-sm font-semibold text-foreground">
            Export Project
          </h2>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Format cards */}
        <div className="p-5 flex gap-3">
          <button
            onClick={() => handleExport("markdown")}
            disabled={loading !== null}
            className="flex-1 flex flex-col items-center gap-2 p-4 rounded-xl border border-border hover:border-ring/40 hover:bg-ring/5 transition-all disabled:opacity-50"
          >
            {loading === "markdown" ? (
              <Loader2 className="w-6 h-6 text-ring animate-spin" />
            ) : (
              <FileText className="w-6 h-6 text-ring" />
            )}
            <span className="text-xs font-medium text-foreground">
              Markdown
            </span>
            <span className="text-[10px] text-muted-foreground">.md</span>
          </button>

          <button
            onClick={() => handleExport("json")}
            disabled={loading !== null}
            className="flex-1 flex flex-col items-center gap-2 p-4 rounded-xl border border-border hover:border-ring/40 hover:bg-ring/5 transition-all disabled:opacity-50"
          >
            {loading === "json" ? (
              <Loader2 className="w-6 h-6 text-ring animate-spin" />
            ) : (
              <Braces className="w-6 h-6 text-ring" />
            )}
            <span className="text-xs font-medium text-foreground">JSON</span>
            <span className="text-[10px] text-muted-foreground">.json</span>
          </button>
        </div>
      </div>
    </div>
  );
}
