"use client";

import type { RepoDragData } from "./types";

export function RepoCardDragOverlay({ data }: { data: RepoDragData }) {
  return (
    <div
      className="pointer-events-none w-[220px] rounded-lg border border-primary/30 bg-card/95 p-3 shadow-lg shadow-primary/10 backdrop-blur-sm"
      style={{ transform: "rotate(2deg)" }}
    >
      <div className="text-sm font-semibold text-foreground truncate">
        {data.name}
      </div>
      <div className="text-xs text-muted-foreground truncate">{data.owner}</div>
      <div className="mt-1.5 flex items-center gap-2 text-xs text-muted-foreground">
        <span className="text-yellow-400">&#9733; {data.stargazersCount.toLocaleString()}</span>
        {data.isExternal && (
          <span className="rounded bg-primary/10 px-1.5 py-0.5 text-primary text-[10px]">
            external
          </span>
        )}
      </div>
    </div>
  );
}
