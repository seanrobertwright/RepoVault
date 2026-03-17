"use client";

import { useState, useCallback } from "react";
import { StickyNote, Loader2 } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSanitize from "rehype-sanitize";

interface ProjectNotesEditorProps {
  notes: string | null;
  onSave: (notes: string) => Promise<void>;
  placeholder?: string;
}

export function ProjectNotesEditor({
  notes,
  onSave,
  placeholder = "Why is this in your project? How do you use it?",
}: ProjectNotesEditorProps) {
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState(notes ?? "");
  const [saving, setSaving] = useState(false);

  const handleExpand = useCallback(() => {
    setDraft(notes ?? "");
    setExpanded(true);
  }, [notes]);

  const handleCancel = useCallback(() => {
    setExpanded(false);
    setDraft(notes ?? "");
  }, [notes]);

  const handleSave = useCallback(async () => {
    setSaving(true);
    try {
      await onSave(draft);
      setExpanded(false);
    } finally {
      setSaving(false);
    }
  }, [draft, onSave]);

  if (!expanded) {
    return (
      <button
        onClick={handleExpand}
        className="inline-flex items-center gap-1.5 text-xs text-[#8888aa] hover:text-[#b44dff] transition-colors group"
      >
        <StickyNote className="w-3.5 h-3.5" />
        {notes ? (
          <span className="truncate max-w-[200px] text-left">
            {notes.slice(0, 50)}
            {notes.length > 50 ? "..." : ""}
          </span>
        ) : (
          <span className="opacity-60 group-hover:opacity-100">Add notes</span>
        )}
      </button>
    );
  }

  return (
    <div className="mt-2 space-y-2">
      <textarea
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder={placeholder}
        rows={4}
        className="w-full rounded-lg bg-[#0d0d1a] border border-[#2a2a3e] text-sm text-[#e0e0ff] placeholder-[#666680] p-3 resize-y focus:outline-none focus:border-[#b44dff] focus:ring-1 focus:ring-[#b44dff]/30 transition-colors"
      />

      {/* Markdown preview */}
      {draft.trim() && (
        <div className="rounded-lg bg-[#0d0d1a]/50 border border-[#2a2a3e]/50 p-3 text-xs text-[#aaaacc] prose prose-invert prose-xs max-w-none">
          <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeSanitize]}>
            {draft}
          </ReactMarkdown>
        </div>
      )}

      <div className="flex items-center gap-2">
        <button
          onClick={handleSave}
          disabled={saving}
          className="px-3 py-1 rounded-md text-xs font-medium bg-[#b44dff] text-white hover:bg-[#b44dff]/80 disabled:opacity-50 transition-colors inline-flex items-center gap-1.5"
        >
          {saving && <Loader2 className="w-3 h-3 animate-spin" />}
          Save
        </button>
        <button
          onClick={handleCancel}
          className="px-3 py-1 rounded-md text-xs text-[#8888aa] hover:text-[#e0e0ff] transition-colors"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
