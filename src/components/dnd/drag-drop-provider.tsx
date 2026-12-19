"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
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
  type DragOverEvent,
  type DragMoveEvent,
} from "@dnd-kit/core";
import { useToast } from "@/components/ui/toast";
import { useRouter } from "@/shell/navigation";
import { RepoCardDragOverlay } from "./repo-card-drag-overlay";
import { DropPickerDialog } from "./drop-picker-dialog";
import { parseDroppableId, DROPPABLE_IDS, type RepoDragData, type DropTarget } from "./types";
import type { ImportedRepo, NewProjectRepos, NewRepoCollection, SingleImport } from "@/generated/api-types";

interface PendingDrop {
  repo: RepoDragData;
  target: DropTarget;
}

interface DragDropContextValue {
  isDraggingRepo: boolean;
  pendingDrop: PendingDrop | null;
  clearPendingDrop: () => void;
  hoveredDropId: string | null;
  autoExpandCollections: boolean;
  autoExpandProjects: boolean;
}

const DragDropContext = createContext<DragDropContextValue>({
  isDraggingRepo: false,
  pendingDrop: null,
  clearPendingDrop: () => {},
  hoveredDropId: null,
  autoExpandCollections: false,
  autoExpandProjects: false,
});

export function useDragDropContext() {
  return useContext(DragDropContext);
}

/**
 * Find the closest ancestor (or self) with data-drop-id at a given pointer position.
 * This is used for sub-items inside nested DndContexts that can't register
 * droppables in the top-level context.
 */
function hitTestDropId(x: number, y: number): { id: string; name: string | undefined } | null {
  const elements = document.elementsFromPoint(x, y);
  for (const el of elements) {
    const dropId = (el as HTMLElement).dataset?.dropId;
    if (dropId) {
      return { id: dropId, name: (el as HTMLElement).dataset?.dropName };
    }
  }
  return null;
}

export function DragDropProvider({ children }: { children: ReactNode }) {
  const [activeData, setActiveData] = useState<RepoDragData | null>(null);
  const [pendingDrop, setPendingDrop] = useState<PendingDrop | null>(null);
  const [hoveredDropId, setHoveredDropId] = useState<string | null>(null);
  const [autoExpandCollections, setAutoExpandCollections] = useState(false);
  const [autoExpandProjects, setAutoExpandProjects] = useState(false);
  const { showToast } = useToast();
  const router = useRouter();

  // Track pointer position for DOM hit-testing on drop
  const pointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // Auto-expand timers
  const collectionsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const projectsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearAutoExpandTimers = useCallback(() => {
    for (const timer of [collectionsTimerRef, projectsTimerRef]) {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);
  useEffect(() => clearAutoExpandTimers, [clearAutoExpandTimers]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  );

  // Highlight the hovered sub-item via DOM attribute (since sub-items aren't registered droppables)
  useEffect(() => {
    // Clear previous
    document.querySelectorAll("[data-drop-hover]").forEach((el) => {
      el.removeAttribute("data-drop-hover");
    });
    // Set current
    if (hoveredDropId && activeData) {
      const el = document.querySelector(`[data-drop-id="${hoveredDropId}"]`);
      if (el) el.setAttribute("data-drop-hover", "true");
    }
  }, [hoveredDropId, activeData]);

  const executeDrop = useCallback(async (repo: RepoDragData, target: DropTarget) => {
    let repoId = repo.repoId;

    if (repo.isExternal) {
      try {
        const res = await fetch("/api/repos/import-single", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fullName: repo.fullName, star: true } satisfies SingleImport),
        });
        if (!res.ok) throw new Error("Import failed");
        const imported: ImportedRepo = await res.json();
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
          body: JSON.stringify({ collectionId: target.id } satisfies NewRepoCollection),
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
          body: JSON.stringify({ repoId, status: "evaluating" } satisfies NewProjectRepos),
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

  // Track pointer + detect hover over droppables (registered ones and data-drop-id elements)
  const handleDragMove = useCallback((event: DragMoveEvent) => {
    const pointer = event.activatorEvent as PointerEvent;
    if (pointer) {
      // delta is relative to start, but we need absolute position
      // Use the original event's client coords + delta
      const x = (pointer.clientX ?? 0) + (event.delta?.x ?? 0);
      const y = (pointer.clientY ?? 0) + (event.delta?.y ?? 0);
      pointerRef.current = { x, y };

      // Check for data-drop-id elements under pointer (sub-items in nested DndContext)
      const hit = hitTestDropId(x, y);
      if (hit) {
        setHoveredDropId(hit.id);
        return;
      }
    }

    // Fall back to dnd-kit's detected droppable
    const overId = event.over?.id as string | undefined;
    setHoveredDropId(overId ?? null);
  }, []);

  // Use onDragOver for auto-expand (fires when entering/leaving registered droppables)
  const handleDragOver = useCallback((event: DragOverEvent) => {
    const overId = event.over?.id as string | undefined;

    // Auto-expand collections on hover
    if (overId === DROPPABLE_IDS.collectionParent && !collectionsTimerRef.current) {
      collectionsTimerRef.current = setTimeout(() => {
        collectionsTimerRef.current = null;
        setAutoExpandCollections(true);
      }, 500);
    } else if (overId !== DROPPABLE_IDS.collectionParent && collectionsTimerRef.current) {
      clearTimeout(collectionsTimerRef.current);
      collectionsTimerRef.current = null;
    }

    // Auto-expand projects on hover
    if (overId === DROPPABLE_IDS.projectParent && !projectsTimerRef.current) {
      projectsTimerRef.current = setTimeout(() => {
        projectsTimerRef.current = null;
        setAutoExpandProjects(true);
      }, 500);
    } else if (overId !== DROPPABLE_IDS.projectParent && projectsTimerRef.current) {
      clearTimeout(projectsTimerRef.current);
      projectsTimerRef.current = null;
    }
  }, []);

  const handleDragEnd = useCallback((event: DragEndEvent) => {
    const data = event.active.data.current as RepoDragData | undefined;
    setActiveData(null);
    setHoveredDropId(null);
    setAutoExpandCollections(false);
    setAutoExpandProjects(false);
    clearAutoExpandTimers();

    if (data?.type !== "repo-card") return;

    // First check DOM hit-test for sub-items (inside nested DndContext)
    const { x, y } = pointerRef.current;
    const hit = hitTestDropId(x, y);
    if (hit) {
      const target = parseDroppableId(hit.id);
      if (target) {
        target.name = hit.name;
        executeDrop(data, target);
        return;
      }
    }

    // Fall back to dnd-kit's registered droppable (parent labels, security)
    if (!event.over) return;
    const target = parseDroppableId(event.over.id as string);
    if (!target) return;

    target.name = event.over.data.current?.name;

    if (target.id || target.type === "security") {
      executeDrop(data, target);
    } else {
      setPendingDrop({ repo: data, target });
    }
  }, [executeDrop, clearAutoExpandTimers]);

  const clearPendingDrop = useCallback(() => {
    setPendingDrop(null);
  }, []);

  return (
    <DragDropContext.Provider
      value={{
        isDraggingRepo: activeData !== null,
        pendingDrop,
        clearPendingDrop,
        hoveredDropId,
        autoExpandCollections,
        autoExpandProjects,
      }}
    >
      <DndContext
        id="repo-drag-drop"
        sensors={sensors}
        collisionDetection={pointerWithin}
        onDragStart={handleDragStart}
        onDragMove={handleDragMove}
        onDragOver={handleDragOver}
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
