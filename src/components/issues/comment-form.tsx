"use client";

import { useState } from "react";
import { useCreateComment } from "@/hooks/use-issues";

interface CommentFormProps {
  owner: string;
  repo: string;
  number: number;
  onCommentCreated?: () => void;
}

export function CommentForm({ owner, repo, number, onCommentCreated }: CommentFormProps) {
  const [body, setBody] = useState("");
  const mutation = useCreateComment(owner, repo, number);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim() || mutation.isPending) return;

    mutation.mutate(body.trim(), {
      onSuccess: () => {
        setBody("");
        setSuccess(true);
        setTimeout(() => setSuccess(false), 2000);
        onCommentCreated?.();
      },
    });
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="Add a comment..."
        disabled={mutation.isPending}
        rows={4}
        className="w-full bg-card border border-border rounded-lg px-4 py-3 text-sm text-foreground placeholder-muted-foreground/50 outline-none focus:border-primary/40 resize-y disabled:opacity-50 transition-colors"
      />
      <div className="flex items-center justify-between">
        {success && (
          <span className="text-xs text-chart-5">Comment added successfully!</span>
        )}
        <div className="flex-1" />
        <button
          type="submit"
          disabled={mutation.isPending || !body.trim()}
          className="px-4 py-2 text-sm font-medium rounded-lg bg-primary//10 border border-primary/30 text-primary hover:bg-primary//20 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {mutation.isPending ? "Submitting..." : "Comment"}
        </button>
      </div>
    </form>
  );
}
