"use client";

import { useState, useRef, useEffect } from "react";
import { FolderPlus, Check, Plus, X } from "lucide-react";
import { RadioTiles } from "@/components/ui/radio-tiles";
import type {
  Collection,
  CollectionSummary,
  CollectionWithCount,
  NewCollection,
  NewRepoCollection,
} from "@/generated/api-types";

const QUICK_COLORS = ["#00f0ff", "#ff2d95", "#b44dff", "#00ff88", "#ff6e27", "#f0c000"];

export function AddToCollectionButton({ repoId }: { repoId: string }) {
  const [open, setOpen] = useState(false);
  const [collections, setCollections] = useState<CollectionSummary[]>([]);
  const [repoCollections, setRepoCollections] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState("#00f0ff");
  const [creating, setCreating] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    async function fetchData() {
      setLoading(true);
      try {
        const [colRes, repoColRes] = await Promise.all([
          fetch("/api/collections"),
          fetch(`/api/repos/${encodeURIComponent(repoId)}/collections`),
        ]);
        if (colRes.ok) {
          const data: CollectionWithCount[] = await colRes.json();
          if (!cancelled) setCollections(data.map(({ id, name, color }) => ({ id, name, color })));
        }
        if (repoColRes.ok) {
          const data: CollectionSummary[] = await repoColRes.json();
          if (!cancelled) setRepoCollections(new Set(data.map(({ id }) => id)));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    if (open) fetchData();
    return () => {
      cancelled = true;
    };
  }, [open, repoId]);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  // Don't render for synthetic (trending) repos
  if (repoId.startsWith("github:")) return null;

  const handleAdd = async (collectionId: string) => {
    const res = await fetch(`/api/repos/${encodeURIComponent(repoId)}/collections`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ collectionId } satisfies NewRepoCollection),
    });
    if (res.ok) {
      setRepoCollections((prev) => new Set(prev).add(collectionId));
      window.dispatchEvent(new Event("collections-changed"));
    }
  };

  const handleRemove = async (collectionId: string) => {
    const res = await fetch(
      `/api/repos/${encodeURIComponent(repoId)}/collections?collectionId=${collectionId}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      setRepoCollections((prev) => {
        const next = new Set(prev);
        next.delete(collectionId);
        return next;
      });
      window.dispatchEvent(new Event("collections-changed"));
    }
  };

  const handleCreate = async () => {
    if (!newName.trim()) return;
    setCreating(true);
    try {
      const res = await fetch("/api/collections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName.trim(), color: newColor } satisfies NewCollection),
      });
      if (res.ok) {
        const col: Collection = await res.json();
        setCollections((prev) => [...prev, { id: col.id, name: col.name, color: col.color }]);
        window.dispatchEvent(new Event("collections-changed"));
        // Auto-add the repo to the new collection
        await handleAdd(col.id);
        setNewName("");
        setNewColor("#00f0ff");
      }
    } finally {
      setCreating(false);
    }
  };

  const added = collections.filter((c) => repoCollections.has(c.id));
  const available = collections.filter((c) => !repoCollections.has(c.id));

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setOpen(!open)}
        className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-primary border border-destructive/20 hover:border-primary/40 rounded-lg px-3 py-1.5 transition-all"
      >
        <FolderPlus className="w-3.5 h-3.5" />
        {added.length > 0 ? `${added.length} Collection${added.length > 1 ? "s" : ""}` : "Add to Collection"}
      </button>

      {open && (
        <div className="absolute z-50 mt-2 right-0 w-72 bg-card border border-destructive/30 rounded-xl p-3 shadow-[0_0_30px_rgba(0,0,0,0.5)] flex flex-col gap-3">
          {loading ? (
            <div className="text-xs text-muted-foreground text-center py-2">Loading...</div>
          ) : (
            <>
              {/* Already added */}
              {added.length > 0 && (
                <div>
                  <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-2">
                    In Collections
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {added.map((col) => (
                      <button
                        key={col.id}
                        onClick={() => handleRemove(col.id)}
                        className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full border transition-all hover:opacity-80"
                        style={{
                          borderColor: `${col.color}50`,
                          backgroundColor: `${col.color}15`,
                          color: col.color,
                        }}
                      >
                        <Check className="w-3 h-3" />
                        {col.name}
                        <X className="w-3 h-3 ml-0.5 opacity-60" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Available to add */}
              {available.length > 0 && (
                <div>
                  <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-2">
                    Available
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {available.map((col) => (
                      <button
                        key={col.id}
                        onClick={() => handleAdd(col.id)}
                        className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full border transition-all hover:opacity-80"
                        style={{
                          borderColor: `${col.color}30`,
                          backgroundColor: `${col.color}08`,
                          color: `${col.color}aa`,
                        }}
                      >
                        <Plus className="w-3 h-3" />
                        {col.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Create new */}
              <div className="border-t border-destructive/10 pt-3">
                <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-2">
                  Create New
                </p>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Collection name"
                    className="flex-1 bg-background border border-destructive/20 rounded-lg px-2 py-1.5 text-xs text-foreground placeholder-muted-foreground/50 outline-none focus:border-primary/50 transition-all"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleCreate();
                    }}
                  />
                  <button
                    onClick={handleCreate}
                    disabled={creating || !newName.trim()}
                    className="px-2 py-1.5 rounded-lg bg-primary/10 border border-primary/30 text-primary text-xs hover:bg-primary/20 transition-all disabled:opacity-40"
                  >
                    {creating ? "..." : "Add"}
                  </button>
                </div>
                <RadioTiles
                  label="Collection color"
                  className="flex gap-1.5 mt-2"
                  options={QUICK_COLORS.map((c) => ({
                    value: c,
                    label: `Color ${c}`,
                    style: { backgroundColor: c },
                  }))}
                  value={newColor}
                  onChange={setNewColor}
                  tileClassName={(selected) =>
                    `w-5 h-5 rounded-full border transition-all ${selected ? "border-white/50 scale-110" : "border-transparent"}`
                  }
                />
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
