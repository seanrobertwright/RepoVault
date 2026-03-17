"use client";

import { useState } from "react";
import { FileText, Braces, X, Loader2 } from "lucide-react";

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
        const data = await res.json();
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
      <div className="bg-[#16162a] border border-[#b44dff]/30 rounded-xl shadow-[0_0_40px_rgba(180,77,255,0.15)] w-full max-w-sm mx-4">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#b44dff]/10">
          <h2 className="text-sm font-semibold text-[#e0e0ff]">
            Export Project
          </h2>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-[#8888aa] hover:text-[#ff2d95] hover:bg-[#ff2d95]/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Format cards */}
        <div className="p-5 flex gap-3">
          <button
            onClick={() => handleExport("markdown")}
            disabled={loading !== null}
            className="flex-1 flex flex-col items-center gap-2 p-4 rounded-xl border border-[#2a2a3e] hover:border-[#b44dff]/40 hover:bg-[#b44dff]/5 transition-all disabled:opacity-50"
          >
            {loading === "markdown" ? (
              <Loader2 className="w-6 h-6 text-[#b44dff] animate-spin" />
            ) : (
              <FileText className="w-6 h-6 text-[#b44dff]" />
            )}
            <span className="text-xs font-medium text-[#e0e0ff]">
              Markdown
            </span>
            <span className="text-[10px] text-[#8888aa]">.md</span>
          </button>

          <button
            onClick={() => handleExport("json")}
            disabled={loading !== null}
            className="flex-1 flex flex-col items-center gap-2 p-4 rounded-xl border border-[#2a2a3e] hover:border-[#b44dff]/40 hover:bg-[#b44dff]/5 transition-all disabled:opacity-50"
          >
            {loading === "json" ? (
              <Loader2 className="w-6 h-6 text-[#b44dff] animate-spin" />
            ) : (
              <Braces className="w-6 h-6 text-[#b44dff]" />
            )}
            <span className="text-xs font-medium text-[#e0e0ff]">JSON</span>
            <span className="text-[10px] text-[#8888aa]">.json</span>
          </button>
        </div>
      </div>
    </div>
  );
}
