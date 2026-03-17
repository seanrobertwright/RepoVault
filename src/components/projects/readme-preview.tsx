"use client";

import { useState, useCallback } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { FileText, ChevronDown, ChevronUp, Loader2 } from "lucide-react";

interface ReadmePreviewProps {
  owner: string;
  name: string;
  repoId: string;
}

export function ReadmePreview({ owner, name, repoId }: ReadmePreviewProps) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [content, setContent] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  const handleToggle = useCallback(async () => {
    if (!open && content === null && !loading) {
      // First open: fetch README
      setLoading(true);
      setError(false);
      try {
        const res = await fetch(
          `/api/repos/${encodeURIComponent(repoId)}/readme`
        );
        if (!res.ok) throw new Error("fetch failed");
        const data = await res.json();
        setContent(data.content || "");
      } catch {
        setError(true);
      } finally {
        setLoading(false);
      }
    }
    setOpen((prev) => !prev);
  }, [open, content, loading, repoId]);

  // Truncate to ~300 chars for collapsed preview
  const truncated =
    content && content.length > 300 ? content.slice(0, 300) + "..." : content;
  const canExpand = content !== null && content.length > 300;

  return (
    <div className="border-t border-[#2a2a3e] mt-1 pt-2">
      <button
        onClick={(e) => {
          e.stopPropagation();
          handleToggle();
        }}
        className="inline-flex items-center gap-1 text-[10px] font-medium text-[#8888aa] hover:text-[#b44dff] transition-colors"
      >
        <FileText className="w-3 h-3" />
        README
        {open ? (
          <ChevronUp className="w-3 h-3" />
        ) : (
          <ChevronDown className="w-3 h-3" />
        )}
      </button>

      {open && (
        <div
          className="mt-2 text-xs text-[#e0e0ff]/80 leading-relaxed"
          onClick={(e) => e.stopPropagation()}
        >
          {loading && (
            <div className="flex items-center gap-1.5 py-3 text-[#8888aa]">
              <Loader2 className="w-3 h-3 animate-spin" />
              Loading README...
            </div>
          )}

          {error && (
            <p className="text-[#8888aa] text-[10px] py-2">
              README not available
            </p>
          )}

          {!loading && !error && content !== null && (
            <>
              {content === "" ? (
                <p className="text-[#8888aa] text-[10px] py-2">
                  No README found
                </p>
              ) : (
                <>
                  <div className="readme-preview-content overflow-hidden">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {expanded ? content : (truncated ?? "")}
                    </ReactMarkdown>
                  </div>
                  {canExpand && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setExpanded((prev) => !prev);
                      }}
                      className="text-[10px] text-[#b44dff] hover:text-[#b44dff]/80 mt-1 transition-colors"
                    >
                      {expanded ? "Show less" : "Show more"}
                    </button>
                  )}
                </>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
