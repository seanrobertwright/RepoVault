"use client";

import { useState, useCallback } from "react";
import { Plus, X } from "lucide-react";
import { CollectionBadge } from "./collection-badge";
import { RadioTiles } from "@/components/ui/radio-tiles";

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
          <span className="text-xs text-muted-foreground">No collections assigned</span>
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
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-primary border border-destructive/20 hover:border-primary/40 rounded-lg px-3 py-1.5 transition-all"
        >
          {showDropdown ? (
            <X className="w-3 h-3" />
          ) : (
            <Plus className="w-3 h-3" />
          )}
          {showDropdown ? "Close" : "Add to Collection"}
        </button>

        {showDropdown && (
          <div className="absolute z-10 mt-2 left-0 w-72 bg-card border border-destructive/30 rounded-xl p-3 shadow-[0_0_30px_rgba(0,0,0,0.5)] flex flex-col gap-3">
            {/* Existing collections to add */}
            {unattachedCollections.length > 0 && (
              <div>
                <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-2">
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
            <div className="border-t border-destructive/10 pt-3">
              <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-2">
                Create New Collection
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newCollectionName}
                  onChange={(e) => setNewCollectionName(e.target.value)}
                  placeholder="Collection name"
                  className="flex-1 bg-background border border-destructive/20 rounded-lg px-2 py-1.5 text-xs text-foreground placeholder-muted-foreground/50 outline-none focus:border-primary/50 transition-all"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleCreate();
                  }}
                />
                <button
                  onClick={handleCreate}
                  className="px-2 py-1.5 rounded-lg bg-primary/10 border border-primary/30 text-primary text-xs hover:bg-primary/20 transition-all"
                >
                  Add
                </button>
              </div>
              {/* Color swatches */}
              <RadioTiles
                label="Collection color"
                className="flex gap-1.5 mt-2"
                options={QUICK_COLORS.map((c) => ({
                  value: c,
                  label: `Color ${c}`,
                  style: { backgroundColor: c },
                }))}
                value={newCollectionColor}
                onChange={setNewCollectionColor}
                tileClassName={(selected) =>
                  `w-5 h-5 rounded-full border transition-all ${selected ? "border-white/50 scale-110" : "border-transparent"}`
                }
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
