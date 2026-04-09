"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useDragDropContext } from "./drag-drop-provider";

export function useAutoExpand(isCurrentlyExpanded: boolean) {
  const { isDraggingRepo } = useDragDropContext();
  const [autoExpanded, setAutoExpanded] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isDraggingRef = useRef(isDraggingRepo);
  isDraggingRef.current = isDraggingRepo;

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

  // Always-stable callbacks -- check isDragging via ref internally
  const handleDragHoverStart = useCallback(() => {
    if (!isDraggingRef.current) return;
    if (timerRef.current) return; // already timing
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      setAutoExpanded(true);
    }, 500);
  }, []);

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
