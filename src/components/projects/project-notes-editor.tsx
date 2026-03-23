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
        className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-ring transition-colors group"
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
        className="w-full rounded-lg bg-background border border-border text-sm text-foreground placeholder-muted-foreground p-3 resize-y focus:outline-none focus:border-ring focus:ring-1 focus:ring-ring/30 transition-colors"
      />

      {/* Markdown preview */}
      {draft.trim() && (
        <div className="rounded-lg bg-background/50 border border-border/50 p-3 text-xs text-muted-foreground prose prose-invert prose-xs max-w-none">
          <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeSanitize]}>
            {draft}
          </ReactMarkdown>
        </div>
      )}

      <div className="flex items-center gap-2">
        <button
          onClick={handleSave}
          disabled={saving}
          className="px-3 py-1 rounded-md text-xs font-medium bg-ring text-white hover:bg-ring//80 disabled:opacity-50 transition-colors inline-flex items-center gap-1.5"
        >
          {saving && <Loader2 className="w-3 h-3 animate-spin" />}
          Save
        </button>
        <button
          onClick={handleCancel}
          className="px-3 py-1 rounded-md text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
