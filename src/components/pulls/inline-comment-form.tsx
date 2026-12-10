"use client";
import { useState } from "react";
import { Send, X, Loader2 } from "lucide-react";
import { focusOnMount } from "@/lib/a11y";

interface InlineCommentFormProps {
  onSubmit: (body: string) => Promise<void>;
  onCancel: () => void;
  placeholder?: string;
  isPending?: boolean;
}

export function InlineCommentForm({
  onSubmit,
  onCancel,
  placeholder = "Write a comment...",
  isPending = false,
}: InlineCommentFormProps) {
  const [body, setBody] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    await onSubmit(body.trim());
    setBody("");
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="border border-primary/20 rounded-md bg-secondary m-2"
    >
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder={placeholder}
        rows={3}
        ref={focusOnMount}
        className="w-full px-3 py-2 bg-transparent text-foreground text-sm placeholder-muted-foreground/50 focus:outline-none resize-y rounded-t-md"
      />
      <div className="flex items-center justify-end gap-2 px-3 py-2 border-t border-border">
        <button
          type="button"
          onClick={onCancel}
          className="px-3 py-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <X className="w-4 h-4" />
        </button>
        <button
          type="submit"
          disabled={!body.trim() || isPending}
          className="flex items-center gap-1 px-3 py-1 text-sm bg-primary/20 border border-primary/30 hover:bg-primary/30 disabled:opacity-50 text-primary rounded"
        >
          {isPending ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <Send className="w-3 h-3" />
          )}
          Comment
        </button>
      </div>
    </form>
  );
}
