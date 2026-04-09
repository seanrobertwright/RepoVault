"use client";

import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  pointerWithin,
  type DragStartEvent,
  type DragEndEvent,
} from "@dnd-kit/core";
import { RepoCardDragOverlay } from "./repo-card-drag-overlay";
import { parseDroppableId, type RepoDragData, type DropTarget } from "./types";

interface PendingDrop {
  repo: RepoDragData;
  target: DropTarget;
}

interface DragDropContextValue {
  isDraggingRepo: boolean;
  pendingDrop: PendingDrop | null;
  clearPendingDrop: () => void;
}

const DragDropContext = createContext<DragDropContextValue>({
  isDraggingRepo: false,
  pendingDrop: null,
  clearPendingDrop: () => {},
});

export function useDragDropContext() {
  return useContext(DragDropContext);
}

export function DragDropProvider({ children }: { children: ReactNode }) {
  const [activeData, setActiveData] = useState<RepoDragData | null>(null);
  const [pendingDrop, setPendingDrop] = useState<PendingDrop | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  );

  const handleDragStart = useCallback((event: DragStartEvent) => {
    const data = event.active.data.current as RepoDragData | undefined;
    if (data?.type === "repo-card") {
      setActiveData(data);
    }
  }, []);

  const handleDragEnd = useCallback((event: DragEndEvent) => {
    const data = event.active.data.current as RepoDragData | undefined;
    setActiveData(null);

    if (data?.type !== "repo-card" || !event.over) return;

    const target = parseDroppableId(event.over.id as string);
    if (!target) return;

    // Read target name from droppable data
    target.name = (event.over.data.current as any)?.name;

    if (target.id || target.type === "security") {
      setPendingDrop({ repo: data, target });
    } else {
      setPendingDrop({ repo: data, target });
    }
  }, []);

  const clearPendingDrop = useCallback(() => {
    setPendingDrop(null);
  }, []);

  return (
    <DragDropContext.Provider
      value={{
        isDraggingRepo: activeData !== null,
        pendingDrop,
        clearPendingDrop,
      }}
    >
      <DndContext
        sensors={sensors}
        collisionDetection={pointerWithin}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        {children}
        <DragOverlay dropAnimation={null}>
          {activeData && <RepoCardDragOverlay data={activeData} />}
        </DragOverlay>
      </DndContext>
    </DragDropContext.Provider>
  );
}
