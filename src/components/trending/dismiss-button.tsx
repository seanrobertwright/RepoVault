"use client";

import { useCallback } from "react";
import { X } from "lucide-react";
import type { RecommendedRepo } from "@/generated/api-types";

interface DismissButtonProps {
  repoFullName: string;
  onDismiss: (repoFullName: string) => void;
}

export function DismissButton({ repoFullName, onDismiss }: DismissButtonProps) {
  const handleDismiss = useCallback(async (e: React.MouseEvent) => {
    e.stopPropagation();
    onDismiss(repoFullName); // Parent handles optimistic removal + undo toast

    try {
      await fetch('/api/dismissed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repoFullName } satisfies RecommendedRepo),
      });
    } catch {
      // Parent undo toast handles revert via callback
    }
  }, [repoFullName, onDismiss]);

  return (
    <button
      onClick={handleDismiss}
      aria-label="Dismiss this repo"
      className="absolute top-3 right-3 opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive bg-background/80 rounded-full p-1 transition-all z-10"
    >
      <X className="w-3.5 h-3.5" />
    </button>
  );
}
