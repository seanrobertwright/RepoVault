"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useDragDropContext } from "./drag-drop-provider";

export function useAutoExpand(isCurrentlyExpanded: boolean) {
  const { isDraggingRepo } = useDragDropContext();
  const [autoExpanded, setAutoExpanded] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!isDraggingRepo && autoExpanded) {
      setAutoExpanded(false);
    }
  }, [isDraggingRepo, autoExpanded]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleDragHoverStart = useCallback(() => {
    if (isCurrentlyExpanded || autoExpanded) return;
    timerRef.current = setTimeout(() => {
      setAutoExpanded(true);
    }, 500);
  }, [isCurrentlyExpanded, autoExpanded]);

  const handleDragHoverEnd = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  return {
    shouldExpand: isCurrentlyExpanded || autoExpanded,
    handleDragHoverStart,
    handleDragHoverEnd,
  };
}
