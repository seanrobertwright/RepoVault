"use client";

import { useState, useCallback } from "react";
import { Plus, X } from "lucide-react";
import { CollectionBadge } from "./collection-badge";

interface CollectionData {
  id: string;
  name: string;
  color: string;
}

interface CollectionManagerProps {
  collections: CollectionData[];
  availableCollections: CollectionData[];
  onAdd: (collectionId: string) => void;
  onRemove: (collectionId: string) => void;
  onCreate: (name: string, color: string) => void;
}

const QUICK_COLORS = [
  "#00f0ff",
  "#ff2d95",
  "#b44dff",
  "#39ff14",
  "#ff6e27",
  "#f0ff00",
];

export function CollectionManager({
  collections,
  availableCollections,
  onAdd,
  onRemove,
  onCreate,
}: CollectionManagerProps) {
  const [showDropdown, setShowDropdown] = useState(false);
  const [newCollectionName, setNewCollectionName] = useState("");
  const [newCollectionColor, setNewCollectionColor] = useState("#00f0ff");

  // Collections not yet added to this repo
  const unattachedCollections = availableCollections.filter(
    (ac) => !collections.some((c) => c.id === ac.id)
  );

  const handleCreate = useCallback(() => {
    if (!newCollectionName.trim()) return;
    onCreate(newCollectionName.trim(), newCollectionColor);
    setNewCollectionName("");
    setNewCollectionColor("#00f0ff");
  }, [newCollectionName, newCollectionColor, onCreate]);

  return (
    <div className="flex flex-col gap-3">
      {/* Current collections */}
      <div className="flex flex-wrap gap-2">
        {collections.length === 0 && (
          <span className="text-xs text-[#8888aa]">No collections assigned</span>
        )}
        {collections.map((col) => (
          <CollectionBadge
            key={col.id}
            name={col.name}
            color={col.color}
            onRemove={() => onRemove(col.id)}
            size="md"
          />
        ))}
      </div>

      {/* Add collection button + dropdown */}
      <div className="relative">
        <button
          onClick={() => setShowDropdown(!showDropdown)}
          className="inline-flex items-center gap-1.5 text-xs text-[#8888aa] hover:text-[#00f0ff] border border-[#ff2d95]/20 hover:border-[#00f0ff]/40 rounded-lg px-3 py-1.5 transition-all"
        >
          {showDropdown ? (
            <X className="w-3 h-3" />
          ) : (
            <Plus className="w-3 h-3" />
          )}
          {showDropdown ? "Close" : "Add to Collection"}
        </button>

        {showDropdown && (
          <div className="absolute z-10 mt-2 left-0 w-72 bg-[#16162a] border border-[#ff2d95]/30 rounded-xl p-3 shadow-[0_0_30px_rgba(0,0,0,0.5)] flex flex-col gap-3">
            {/* Existing collections to add */}
            {unattachedCollections.length > 0 && (
              <div>
                <p className="text-[10px] text-[#8888aa] uppercase tracking-wider mb-2">
                  Available Collections
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {unattachedCollections.map((col) => (
                    <CollectionBadge
                      key={col.id}
                      name={col.name}
                      color={col.color}
                      onClick={() => {
                        onAdd(col.id);
                      }}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Create new collection */}
            <div className="border-t border-[#ff2d95]/10 pt-3">
              <p className="text-[10px] text-[#8888aa] uppercase tracking-wider mb-2">
                Create New Collection
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newCollectionName}
                  onChange={(e) => setNewCollectionName(e.target.value)}
                  placeholder="Collection name"
                  className="flex-1 bg-[#0a0a14] border border-[#ff2d95]/20 rounded-lg px-2 py-1.5 text-xs text-[#e0e0ff] placeholder-[#8888aa]/50 outline-none focus:border-[#00f0ff]/50 transition-all"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleCreate();
                  }}
                />
                <button
                  onClick={handleCreate}
                  className="px-2 py-1.5 rounded-lg bg-[#00f0ff]/10 border border-[#00f0ff]/30 text-[#00f0ff] text-xs hover:bg-[#00f0ff]/20 transition-all"
                >
                  Add
                </button>
              </div>
              {/* Color swatches */}
              <div className="flex gap-1.5 mt-2">
                {QUICK_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setNewCollectionColor(c)}
                    className={`w-5 h-5 rounded-full border transition-all ${
                      newCollectionColor === c
                        ? "border-white/50 scale-110"
                        : "border-transparent"
                    }`}
                    style={{ backgroundColor: c }}
                    aria-label={`Color ${c}`}
                  />
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
