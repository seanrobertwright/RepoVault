"use client";

import { useState, useCallback } from "react";
import { ThumbsUp, ThumbsDown } from "lucide-react";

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
          body: JSON.stringify({ repoFullName }),
        });
      } else {
        // Set feedback
        await fetch('/api/feedback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ repoFullName, feedback: newFeedback }),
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
            ? 'text-[#39ff14] bg-[#39ff14]/10 border-[#39ff14]/30 shadow-[0_0_8px_rgba(57,255,20,0.3)]'
            : 'text-[#8888aa] bg-transparent border-[#8888aa]/20 hover:text-[#39ff14] hover:border-[#39ff14]/20'
        }`}
      >
        <ThumbsUp className="w-4 h-4" />
      </button>
      <button
        onClick={(e) => { e.stopPropagation(); handleFeedback('down'); }}
        aria-label="This is not relevant"
        className={`p-1.5 rounded-md border transition-all ${
          feedback === 'down'
            ? 'text-[#ff2d95] bg-[#ff2d95]/10 border-[#ff2d95]/30 shadow-[0_0_8px_rgba(255,45,149,0.3)]'
            : 'text-[#8888aa] bg-transparent border-[#8888aa]/20 hover:text-[#ff2d95] hover:border-[#ff2d95]/20'
        }`}
      >
        <ThumbsDown className="w-4 h-4" />
      </button>
    </div>
  );
}
