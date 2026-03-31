"use client";

import { CircleDot, CheckCircle, SkipForward } from "lucide-react";

interface IssueStatusBadgeProps {
  state: string;
  stateReason?: string;
}

export function IssueStatusBadge({ state, stateReason }: IssueStatusBadgeProps) {
  if (state === "open") {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm font-medium text-chart-5">
        <CircleDot className="w-4 h-4" />
        Open
      </span>
    );
  }

  if (stateReason === "not_planned") {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
        <SkipForward className="w-4 h-4" />
        Not planned
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-medium text-ring">
      <CheckCircle className="w-4 h-4" />
      Closed
    </span>
  );
}
