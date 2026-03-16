"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { FolderPlus, Check, Plus, X } from "lucide-react";

interface Collection {
  id: string;
  name: string;
  color: string;
}

const QUICK_COLORS = ["#00f0ff", "#ff2d95", "#b44dff", "#00ff88", "#ff6e27", "#f0c000"];

export function AddToCollectionButton({ repoId }: { repoId: string }) {
  const [open, setOpen] = useState(false);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [repoCollections, setRepoCollections] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState("#00f0ff");
  const [creating, setCreating] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Don't render for synthetic (trending) repos
  if (repoId.startsWith("github:")) return null;

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [colRes, repoColRes] = await Promise.all([
        fetch("/api/collections"),
        fetch(`/api/repos/${encodeURIComponent(repoId)}/collections`),
      ]);
      if (colRes.ok) {
        const data = await colRes.json();
        setCollections(data.map((c: any) => ({ id: c.id, name: c.name, color: c.color })));
      }
      if (repoColRes.ok) {
        const data = await repoColRes.json();
        setRepoCollections(new Set(data.map((c: any) => c.id)));
      }
    } finally {
      setLoading(false);
    }
  }, [repoId]);

  useEffect(() => {
    if (open) fetchData();
  }, [open, fetchData]);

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

  const handleAdd = async (collectionId: string) => {
    const res = await fetch(`/api/repos/${encodeURIComponent(repoId)}/collections`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ collectionId }),
    });
    if (res.ok) {
      setRepoCollections((prev) => new Set(prev).add(collectionId));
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
    }
  };

  const handleCreate = async () => {
    if (!newName.trim()) return;
    setCreating(true);
    try {
      const res = await fetch("/api/collections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName.trim(), color: newColor }),
      });
      if (res.ok) {
        const col = await res.json();
        setCollections((prev) => [...prev, { id: col.id, name: col.name, color: col.color }]);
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
        className="inline-flex items-center gap-1.5 text-xs text-[#8888aa] hover:text-[#00f0ff] border border-[#ff2d95]/20 hover:border-[#00f0ff]/40 rounded-lg px-3 py-1.5 transition-all"
      >
        <FolderPlus className="w-3.5 h-3.5" />
        {added.length > 0 ? `${added.length} Collection${added.length > 1 ? "s" : ""}` : "Add to Collection"}
      </button>

      {open && (
        <div className="absolute z-50 mt-2 right-0 w-72 bg-[#16162a] border border-[#ff2d95]/30 rounded-xl p-3 shadow-[0_0_30px_rgba(0,0,0,0.5)] flex flex-col gap-3">
          {loading ? (
            <div className="text-xs text-[#8888aa] text-center py-2">Loading...</div>
          ) : (
            <>
              {/* Already added */}
              {added.length > 0 && (
                <div>
                  <p className="text-[10px] text-[#8888aa] uppercase tracking-wider mb-2">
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
                  <p className="text-[10px] text-[#8888aa] uppercase tracking-wider mb-2">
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
              <div className="border-t border-[#ff2d95]/10 pt-3">
                <p className="text-[10px] text-[#8888aa] uppercase tracking-wider mb-2">
                  Create New
                </p>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Collection name"
                    className="flex-1 bg-[#0a0a14] border border-[#ff2d95]/20 rounded-lg px-2 py-1.5 text-xs text-[#e0e0ff] placeholder-[#8888aa]/50 outline-none focus:border-[#00f0ff]/50 transition-all"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleCreate();
                    }}
                  />
                  <button
                    onClick={handleCreate}
                    disabled={creating || !newName.trim()}
                    className="px-2 py-1.5 rounded-lg bg-[#00f0ff]/10 border border-[#00f0ff]/30 text-[#00f0ff] text-xs hover:bg-[#00f0ff]/20 transition-all disabled:opacity-40"
                  >
                    {creating ? "..." : "Add"}
                  </button>
                </div>
                <div className="flex gap-1.5 mt-2">
                  {QUICK_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNewColor(c)}
                      className={`w-5 h-5 rounded-full border transition-all ${
                        newColor === c ? "border-white/50 scale-110" : "border-transparent"
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
