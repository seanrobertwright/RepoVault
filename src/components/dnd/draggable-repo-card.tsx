"use client";

import { useEffect, useRef } from "react";
import { useDraggable } from "@dnd-kit/core";
import { RepoCard, type RepoCardData } from "@/components/dashboard/repo-card";
import { buildRepoDragData, type RepoDragData } from "./types";

interface DraggableRepoCardProps {
  repo: RepoCardData;
  source: RepoDragData["source"];
  onViewerOpen: (repo: RepoCardData) => void;
  className?: string;
}

export function DraggableRepoCard({
  repo,
  source,
  onViewerOpen,
  className,
}: DraggableRepoCardProps) {
  const dragData = buildRepoDragData(repo, source);
  const didDragRef = useRef(false);

  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `draggable-${repo.id}`,
    data: dragData,
  });

  const handlePointerDown = (e: React.PointerEvent) => {
    didDragRef.current = false;
    listeners?.onPointerDown?.(e as any);
  };

  const handleViewerOpen = (r: RepoCardData) => {
    if (didDragRef.current) {
      didDragRef.current = false;
      return;
    }
    onViewerOpen(r);
  };

  useEffect(() => {
    if (isDragging) didDragRef.current = true;
  }, [isDragging]);

  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      onPointerDown={handlePointerDown}
      className={`h-full ${isDragging ? "opacity-40" : "cursor-grab hover:shadow-[0_0_12px_var(--primary-glow,rgba(0,240,255,0.15))] transition-shadow"} ${className ?? ""}`}
      style={{ touchAction: "none" }}
    >
      <RepoCard
        repo={repo}
        onViewerOpen={handleViewerOpen}
        className={className}
      />
    </div>
  );
}
