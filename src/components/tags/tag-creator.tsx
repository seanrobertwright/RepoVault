"use client";

import { useState, useRef, useCallback } from "react";
import { Plus, Trash2 } from "lucide-react";
import { TagBadge } from "./tag-badge";
import { RadioTiles } from "@/components/ui/radio-tiles";
import type { ErrorBody, NewTag, Tag as SavedTag, TagWithCount } from "@/generated/api-types";
import { useRouter } from "@/shell/navigation";

const QUICK_COLORS = ["#00f0ff", "#ff2d95", "#b44dff", "#00ff88", "#ff6e27", "#f0c000", "#ff00ff", "#4488ff"];

type Tag = Pick<TagWithCount, "id" | "name" | "color" | "repoCount">;

export function TagCreator({ initialTags }: { initialTags: Tag[] }) {
  const [tags, setTags] = useState<Tag[]>(initialTags);
  const [name, setName] = useState("");
  const [color, setColor] = useState("#b44dff");
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const handleCreate = useCallback(async () => {
    const trimmed = name.trim();
    if (!trimmed) return;

    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed, color } satisfies NewTag),
      });
      if (!res.ok) {
        const data: Partial<ErrorBody> = await res.json();
        setError(data.error || "Failed to create tag");
        return;
      }
      const tag: SavedTag = await res.json();
      setTags((prev) =>
        [...prev, { id: tag.id, name: tag.name, color: tag.color, repoCount: 0 }].sort(
          (a, b) => b.repoCount - a.repoCount
        )
      );
      setName("");
      // Keep focus for rapid entry
      inputRef.current?.focus();
      router.refresh();
    } finally {
      setCreating(false);
    }
  }, [name, color, router]);

  const handleDelete = useCallback(async (tagId: string) => {
    setDeleting(tagId);
    try {
      const res = await fetch(`/api/tags?id=${tagId}`, { method: "DELETE" });
      if (res.ok) {
        setTags((prev) => prev.filter((t) => t.id !== tagId));
        router.refresh();
      }
    } finally {
      setDeleting(null);
    }
  }, [router]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleCreate();
    }
  };

  const sortedTags = [...tags].sort((a, b) => b.repoCount - a.repoCount);

  return (
    <div className="flex flex-col gap-6">
      {/* Quick-add bar */}
      <div className="bg-card border border-destructive/20 rounded-xl p-5">
        <p className="text-xs text-muted-foreground uppercase tracking-wider mb-3 font-medium">
          Add New Tag
        </p>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 flex-1">
            {/* Color preview dot */}
            <span
              className="w-4 h-4 rounded-full shrink-0 border border-white/10"
              style={{ backgroundColor: color }}
            />
            <input
              ref={inputRef}
              type="text"
              value={name}
              onChange={(e) => { setName(e.target.value); setError(null); }}
              onKeyDown={handleKeyDown}
              placeholder="Tag name — press Enter to add"
              className="flex-1 bg-background border border-destructive/20 rounded-lg px-3 py-2 text-sm text-foreground placeholder-muted-foreground/50 outline-none focus:border-ring/50 transition-all"
            />
          </div>
          <button
            onClick={handleCreate}
            disabled={creating || !name.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-ring/10 border border-ring/30 text-ring text-sm font-medium hover:bg-ring/20 transition-all disabled:opacity-40"
          >
            <Plus className="w-4 h-4" />
            {creating ? "Adding..." : "Add"}
          </button>
        </div>

        {/* Color picker row */}
        <div className="flex items-center gap-2 mt-3">
          <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Color:</span>
          <RadioTiles
            label="Tag color"
            className="flex gap-1.5"
            options={QUICK_COLORS.map((c) => ({
              value: c,
              label: `Color ${c}`,
              style: { backgroundColor: c },
            }))}
            value={color}
            onChange={setColor}
            tileClassName={(selected) =>
              `w-6 h-6 rounded-full border-2 transition-all ${selected ? "border-white/60 scale-110" : "border-transparent hover:border-white/20"}`
            }
          />
        </div>

        {error && (
          <p className="text-xs text-destructive mt-2">{error}</p>
        )}
      </div>

      {/* Tags cloud */}
      {sortedTags.length > 0 && (
        <div className="bg-card border border-destructive/20 rounded-xl p-6">
          <div className="flex flex-wrap gap-3">
            {sortedTags.map((tag) => (
              <TagBadge
                key={tag.id}
                name={tag.name}
                color={tag.color}
                count={tag.repoCount}
                size="md"
              />
            ))}
          </div>
        </div>
      )}

      {/* Tags table */}
      {sortedTags.length > 0 && (
        <div className="bg-card border border-destructive/20 rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-destructive/10">
                <th className="text-left px-5 py-3 text-muted-foreground font-medium text-xs uppercase tracking-wider">
                  Tag
                </th>
                <th className="text-left px-5 py-3 text-muted-foreground font-medium text-xs uppercase tracking-wider">
                  Color
                </th>
                <th className="text-right px-5 py-3 text-muted-foreground font-medium text-xs uppercase tracking-wider">
                  Repos
                </th>
                <th className="text-right px-5 py-3 text-muted-foreground font-medium text-xs uppercase tracking-wider w-16">
                </th>
              </tr>
            </thead>
            <tbody>
              {sortedTags.map((tag) => (
                <tr
                  key={tag.id}
                  className="border-b border-destructive/5 hover:bg-foreground/[0.02] transition-colors"
                >
                  <td className="px-5 py-3">
                    <TagBadge name={tag.name} color={tag.color} />
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-3 h-3 rounded-full"
                        style={{ backgroundColor: tag.color }}
                      />
                      <span className="font-mono text-xs text-muted-foreground">
                        {tag.color}
                      </span>
                    </div>
                  </td>
                  <td className="px-5 py-3 text-right">
                    <span className="text-foreground font-semibold">
                      {tag.repoCount}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-right">
                    <button
                      onClick={() => handleDelete(tag.id)}
                      disabled={deleting === tag.id}
                      className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-all disabled:opacity-40"
                      title={`Delete tag "${tag.name}"`}
                    >
                      {deleting === tag.id ? (
                        <span className="text-xs">...</span>
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {sortedTags.length === 0 && (
        <div className="bg-card border border-destructive/20 rounded-xl p-8 text-center">
          <h3 className="text-xl font-bold text-foreground mb-2">No tags yet</h3>
          <p className="text-muted-foreground">Type a name above and press Enter to create your first tag.</p>
        </div>
      )}
    </div>
  );
}
