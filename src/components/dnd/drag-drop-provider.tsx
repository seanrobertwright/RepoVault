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
import { useToast } from "@/components/ui/toast";
import { useRouter } from "next/navigation";
import { RepoCardDragOverlay } from "./repo-card-drag-overlay";
import { DropPickerDialog } from "./drop-picker-dialog";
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
  const { showToast } = useToast();
  const router = useRouter();

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  );

  const executeDrop = useCallback(async (repo: RepoDragData, target: DropTarget) => {
    let repoId = repo.repoId;

    // Import external repo first
    if (repo.isExternal) {
      try {
        const res = await fetch("/api/repos/import-single", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fullName: repo.fullName, star: true }),
        });
        if (!res.ok) throw new Error("Import failed");
        const imported = await res.json();
        repoId = imported.id;
      } catch {
        showToast({ type: "error", message: `Failed to save ${repo.name}` });
        return;
      }
    }

    if (target.type === "security") {
      router.push(`/security?newReport=${encodeURIComponent(repo.fullName)}`);
      return;
    }

    if (target.type === "collection" && target.id) {
      try {
        const res = await fetch(`/api/repos/${repoId}/collections`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ collectionId: target.id }),
        });
        if (res.status === 409) {
          showToast({ type: "info", message: `${repo.name} already in ${target.name ?? "collection"}` });
          return;
        }
        if (!res.ok) throw new Error();
        window.dispatchEvent(new Event("collections-changed"));
        const targetId = target.id;
        showToast({
          type: "success",
          message: `Added ${repo.name} to ${target.name ?? "collection"}`,
          action: {
            label: "Undo",
            onClick: async () => {
              await fetch(`/api/repos/${repoId}/collections?collectionId=${targetId}`, { method: "DELETE" });
              window.dispatchEvent(new Event("collections-changed"));
            },
          },
        });
      } catch {
        showToast({ type: "error", message: `Failed to add ${repo.name}` });
      }
      return;
    }

    if (target.type === "project" && target.id) {
      try {
        const res = await fetch(`/api/projects/${target.id}/repos`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ repoId, status: "evaluating" }),
        });
        if (res.status === 409) {
          showToast({ type: "info", message: `${repo.name} already in ${target.name ?? "project"}` });
          return;
        }
        if (!res.ok) throw new Error();
        window.dispatchEvent(new Event("projects-changed"));
        showToast({
          type: "success",
          message: `Added ${repo.name} to ${target.name ?? "project"}`,
        });
      } catch {
        showToast({ type: "error", message: `Failed to add ${repo.name}` });
      }
      return;
    }

    // Parent label drop (no target.id) -- set pending for picker dialog
    setPendingDrop({ repo: { ...repo, repoId }, target });
  }, [router, showToast]);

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

    target.name = (event.over.data.current as any)?.name;

    if (target.id || target.type === "security") {
      executeDrop(data, target);
    } else {
      setPendingDrop({ repo: data, target });
    }
  }, [executeDrop]);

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
        id="repo-drag-drop"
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
      <DropPickerDialog />
    </DragDropContext.Provider>
  );
}
