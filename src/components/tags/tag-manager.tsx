"use client";

import { useState, useCallback } from "react";
import { Plus, X } from "lucide-react";
import { TagBadge } from "./tag-badge";

interface TagData {
  id: string;
  name: string;
  color: string;
}

interface TagManagerProps {
  /** Currently attached tags */
  tags: TagData[];
  /** All available tags for the user */
  availableTags: TagData[];
  /** Called when a tag is added */
  onAdd: (tagId: string) => void;
  /** Called when a tag is removed */
  onRemove: (tagId: string) => void;
  /** Called to create a brand new tag */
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

export function TagManager({
  tags,
  availableTags,
  onAdd,
  onRemove,
  onCreate,
}: TagManagerProps) {
  const [showDropdown, setShowDropdown] = useState(false);
  const [newTagName, setNewTagName] = useState("");
  const [newTagColor, setNewTagColor] = useState("#00f0ff");

  // Tags not yet added to this repo
  const unattachedTags = availableTags.filter(
    (at) => !tags.some((t) => t.id === at.id)
  );

  const handleCreate = useCallback(() => {
    if (!newTagName.trim()) return;
    onCreate(newTagName.trim(), newTagColor);
    setNewTagName("");
    setNewTagColor("#00f0ff");
  }, [newTagName, newTagColor, onCreate]);

  return (
    <div className="flex flex-col gap-3">
      {/* Current tags */}
      <div className="flex flex-wrap gap-2">
        {tags.length === 0 && (
          <span className="text-xs text-[#8888aa]">No tags assigned</span>
        )}
        {tags.map((tag) => (
          <TagBadge
            key={tag.id}
            name={tag.name}
            color={tag.color}
            onRemove={() => onRemove(tag.id)}
            size="md"
          />
        ))}
      </div>

      {/* Add tag button + dropdown */}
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
          {showDropdown ? "Close" : "Add Tag"}
        </button>

        {showDropdown && (
          <div className="absolute z-10 mt-2 left-0 w-72 bg-[#16162a] border border-[#ff2d95]/30 rounded-xl p-3 shadow-[0_0_30px_rgba(0,0,0,0.5)] flex flex-col gap-3">
            {/* Existing tags to add */}
            {unattachedTags.length > 0 && (
              <div>
                <p className="text-[10px] text-[#8888aa] uppercase tracking-wider mb-2">
                  Available Tags
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {unattachedTags.map((tag) => (
                    <TagBadge
                      key={tag.id}
                      name={tag.name}
                      color={tag.color}
                      onClick={() => {
                        onAdd(tag.id);
                      }}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Create new tag */}
            <div className="border-t border-[#ff2d95]/10 pt-3">
              <p className="text-[10px] text-[#8888aa] uppercase tracking-wider mb-2">
                Create New Tag
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newTagName}
                  onChange={(e) => setNewTagName(e.target.value)}
                  placeholder="Tag name"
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
                    onClick={() => setNewTagColor(c)}
                    className={`w-5 h-5 rounded-full border transition-all ${
                      newTagColor === c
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
