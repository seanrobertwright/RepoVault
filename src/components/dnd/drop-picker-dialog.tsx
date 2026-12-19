"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { X, Plus, Loader2, Search } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { useDragDropContext } from "./drag-drop-provider";
import type { RepoDragData, DropTarget } from "./types";
import type {
  Collection,
  CollectionWithCount,
  ImportedRepo,
  NewCollection,
  NewProject,
  NewProjectRepos,
  NewRepoCollection,
  SingleImport,
  Project,
  ProjectWithRepos,
} from "@/generated/api-types";

interface ListItem {
  id: string;
  name: string;
}

export function DropPickerDialog() {
  const { pendingDrop, clearPendingDrop } = useDragDropContext();
  if (!pendingDrop) return null;

  const { id, type } = pendingDrop.target;
  if (id || type === "security") return null;
  return (
    <DropPicker key={type} repo={pendingDrop.repo} targetType={type} onClose={clearPendingDrop} />
  );
}

/** Mounted only while the dialog is open, so every opening starts afresh. */
function DropPicker({
  repo,
  targetType,
  onClose,
}: {
  repo: RepoDragData;
  targetType: "collection" | "project";
  onClose: () => void;
}) {
  const { showToast } = useToast();

  const [items, setItems] = useState<ListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  // Fetch items when dialog opens
  useEffect(() => {
    const endpoint = targetType === "collection" ? "/api/collections" : "/api/projects";
    fetch(endpoint)
      .then((res) => res.json())
      .then((list: CollectionWithCount[] | ProjectWithRepos[]) => {
        setItems(list.map((item) => ({ id: item.id, name: item.name })));
      })
      .catch(() => {
        setItems([]);
      })
      .finally(() => setLoading(false));
  }, [targetType]);

  // Focus search on open
  useEffect(() => {
    const timer = setTimeout(() => searchRef.current?.focus(), 50);
    return () => clearTimeout(timer);
  }, []);

  const executeDrop = useCallback(
    async (repo: RepoDragData, target: DropTarget) => {
      let repoId = repo.repoId;

      // Import external repo first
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
          showToast({
            type: "success",
            message: `Added ${repo.name} to ${target.name ?? "collection"}`,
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
      }
    },
    [showToast]
  );

  const handleSelect = useCallback(
    async (item: ListItem) => {
      const target: DropTarget = {
        type: targetType,
        id: item.id,
        name: item.name,
      };
      await executeDrop(repo, target);
      onClose();
    },
    [repo, targetType, executeDrop, onClose]
  );

  const handleCreate = useCallback(async () => {
    if (!newName.trim()) return;

    setCreating(true);
    try {
      const endpoint = targetType === "collection" ? "/api/collections" : "/api/projects";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Both endpoints take a name.
        body: JSON.stringify({ name: newName.trim() } satisfies NewCollection & NewProject),
      });
      if (!res.ok) throw new Error();
      const created: Collection | Project = await res.json();
      const itemId = created.id;
      const itemName = created.name ?? newName.trim();

      // Now add repo to the newly created item
      const target: DropTarget = {
        type: targetType,
        id: itemId,
        name: itemName,
      };
      await executeDrop(repo, target);

      // Notify sidebar to refresh
      const event = targetType === "collection" ? "collections-changed" : "projects-changed";
      window.dispatchEvent(new Event(event));

      onClose();
    } catch {
      showToast({ type: "error", message: `Failed to create ${targetType}` });
    } finally {
      setCreating(false);
    }
  }, [repo, newName, targetType, executeDrop, onClose, showToast]);

  const filtered = items.filter((item) =>
    item.name.toLowerCase().includes(search.toLowerCase())
  );

  const label = targetType === "collection" ? "Collection" : "Project";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        role="presentation"
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Dialog */}
      <div className="relative z-10 w-full max-w-sm rounded-lg border border-border bg-card p-4 shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-foreground">
            Add <span className="text-primary">{repo.name}</span> to {label}
          </h3>
          <button
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Search */}
        <div className="relative mb-3">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            ref={searchRef}
            type="text"
            placeholder={`Search ${targetType === "collection" ? "collections" : "projects"}...`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-md border border-border bg-background py-1.5 pl-8 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </div>

        {/* List */}
        <div className="max-h-48 overflow-y-auto mb-3 space-y-0.5">
          {loading ? (
            <div className="flex items-center justify-center py-6">
              <Loader2 size={18} className="animate-spin text-muted-foreground" />
            </div>
          ) : filtered.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-4">
              {items.length === 0 ? `No ${targetType === "collection" ? "collections" : "projects"} yet` : "No matches"}
            </p>
          ) : (
            filtered.map((item) => (
              <button
                key={item.id}
                onClick={() => handleSelect(item)}
                className="w-full text-left px-3 py-2 rounded-md text-sm text-foreground hover:bg-muted transition-colors"
              >
                {item.name}
              </button>
            ))
          )}
        </div>

        {/* Create new */}
        <div className="border-t border-border pt-3">
          <div className="flex gap-2">
            <input
              type="text"
              placeholder={`New ${label.toLowerCase()} name...`}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleCreate();
              }}
              className="flex-1 rounded-md border border-border bg-background py-1.5 px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            />
            <button
              onClick={handleCreate}
              disabled={!newName.trim() || creating}
              className="flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {creating ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Plus size={14} />
              )}
              Create
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
