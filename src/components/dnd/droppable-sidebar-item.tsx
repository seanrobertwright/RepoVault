"use client";

import { type ReactNode } from "react";
import { useDroppable } from "@dnd-kit/core";
import { useDragDropContext } from "./drag-drop-provider";

interface DroppableSidebarItemProps {
  id: string;
  name?: string;
  children: ReactNode;
  className?: string;
}

export function DroppableSidebarItem({
  id,
  name,
  children,
  className,
}: DroppableSidebarItemProps) {
  const { isDraggingRepo, hoveredDropId } = useDragDropContext();
  const { setNodeRef } = useDroppable({ id, data: { name } });

  const isOver = hoveredDropId === id;

  const dropStyles = isDraggingRepo
    ? isOver
      ? "ring-2 ring-primary bg-primary/10 rounded-md"
      : "ring-1 ring-dashed ring-primary/30 rounded-md"
    : "";

  return (
    <div ref={setNodeRef} className={`${dropStyles} ${className ?? ""}`}>
      {children}
    </div>
  );
}
