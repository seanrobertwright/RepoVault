"use client";

import { useState, useCallback } from "react";
import { ThumbsUp, ThumbsDown } from "lucide-react";
import type { NewFeedback, RecommendedRepo } from "@/generated/api-types";

interface FeedbackButtonsProps {
  repoFullName: string;
  initialFeedback?: 'up' | 'down' | null;
}

export function FeedbackButtons({ repoFullName, initialFeedback = null }: FeedbackButtonsProps) {
  const [feedback, setFeedback] = useState<'up' | 'down' | null>(initialFeedback);

  const handleFeedback = useCallback(async (type: 'up' | 'down') => {
    const newFeedback = feedback === type ? null : type; // Toggle off if same
    const prevFeedback = feedback;
    setFeedback(newFeedback); // Optimistic

    try {
      if (newFeedback === null) {
        // Clear feedback
        await fetch('/api/feedback', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ repoFullName } satisfies RecommendedRepo),
        });
      } else {
        // Set feedback
        await fetch('/api/feedback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ repoFullName, feedback: newFeedback } satisfies NewFeedback),
        });
      }
    } catch {
      setFeedback(prevFeedback); // Revert
    }
  }, [feedback, repoFullName]);

  return (
    <div className="flex items-center gap-1">
      <button
        onClick={(e) => { e.stopPropagation(); handleFeedback('up'); }}
        aria-label="This is relevant"
        className={`p-1.5 rounded-md border transition-all ${
          feedback === 'up'
            ? 'text-chart-5 bg-chart-5/10 border-chart-5/30 shadow-[var(--glow-muted)]'
            : 'text-muted-foreground bg-transparent border-muted-foreground/20 hover:text-chart-5 hover:border-chart-5/20'
        }`}
      >
        <ThumbsUp className="w-4 h-4" />
      </button>
      <button
        onClick={(e) => { e.stopPropagation(); handleFeedback('down'); }}
        aria-label="This is not relevant"
        className={`p-1.5 rounded-md border transition-all ${
          feedback === 'down'
            ? 'text-destructive bg-destructive/10 border-destructive/30 shadow-[var(--glow-muted)]'
            : 'text-muted-foreground bg-transparent border-muted-foreground/20 hover:text-destructive hover:border-destructive/20'
        }`}
      >
        <ThumbsDown className="w-4 h-4" />
      </button>
    </div>
  );
}
