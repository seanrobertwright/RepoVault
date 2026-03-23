"use client";

import {
  GitPullRequest,
  GitMerge,
  GitPullRequestClosed,
  GitPullRequestDraft,
} from "lucide-react";

interface PRStatusBadgeProps {
  state: string;
  merged: boolean;
  draft: boolean;
}

export function PRStatusBadge({ state, merged, draft }: PRStatusBadgeProps) {
  if (merged) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-ring//15 border border-ring/30 text-ring">
        <GitMerge className="w-3.5 h-3.5" />
        Merged
      </span>
    );
  }

  if (state === "closed") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-destructive//15 border border-destructive/30 text-destructive">
        <GitPullRequestClosed className="w-3.5 h-3.5" />
        Closed
      </span>
    );
  }

  if (draft) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-muted-foreground//15 border border-muted-foreground//30 text-muted-foreground">
        <GitPullRequestDraft className="w-3.5 h-3.5" />
        Draft
      </span>
    );
  }

  // Open
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-chart-5//15 border border-chart-5/30 text-chart-5">
      <GitPullRequest className="w-3.5 h-3.5" />
      Open
    </span>
  );
}
