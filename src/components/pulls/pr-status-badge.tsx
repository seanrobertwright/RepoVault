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
      <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-[#b44dff]/15 border border-[#b44dff]/30 text-[#b44dff]">
        <GitMerge className="w-3.5 h-3.5" />
        Merged
      </span>
    );
  }

  if (state === "closed") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-[#ff2d95]/15 border border-[#ff2d95]/30 text-[#ff2d95]">
        <GitPullRequestClosed className="w-3.5 h-3.5" />
        Closed
      </span>
    );
  }

  if (draft) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-[#8888aa]/15 border border-[#8888aa]/30 text-[#8888aa]">
        <GitPullRequestDraft className="w-3.5 h-3.5" />
        Draft
      </span>
    );
  }

  // Open
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-[#39ff14]/15 border border-[#39ff14]/30 text-[#39ff14]">
      <GitPullRequest className="w-3.5 h-3.5" />
      Open
    </span>
  );
}
