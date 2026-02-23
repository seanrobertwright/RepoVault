"use client";

import { useState, useEffect, useCallback } from "react";
import { X } from "lucide-react";

interface CreateCollectionModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (data: {
    name: string;
    description: string;
    color: string;
    icon: string;
  }) => void;
  /** Pass existing data to edit a collection */
  initialData?: {
    name: string;
    description: string;
    color: string;
    icon: string;
  };
}

const PRESET_COLORS = [
  "#00f0ff",
  "#ff2d95",
  "#b44dff",
  "#39ff14",
  "#ff6e27",
  "#f0ff00",
  "#3178c6",
  "#dea584",
];

const PRESET_ICONS = ["", "🔧", "🚀", "📚", "🎨", "🧪", "🛡️", "⚡"];

export function CreateCollectionModal({
  open,
  onClose,
  onSubmit,
  initialData,
}: CreateCollectionModalProps) {
  const [name, setName] = useState(initialData?.name ?? "");
  const [description, setDescription] = useState(
    initialData?.description ?? ""
  );
  const [color, setColor] = useState(initialData?.color ?? "#00f0ff");
  const [icon, setIcon] = useState(initialData?.icon ?? "");

  useEffect(() => {
    if (open && initialData) {
      setName(initialData.name);
      setDescription(initialData.description);
      setColor(initialData.color);
      setIcon(initialData.icon);
    } else if (open) {
      setName("");
      setDescription("");
      setColor("#00f0ff");
      setIcon("");
    }
  }, [open, initialData]);

  const handleSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (!name.trim()) return;
      onSubmit({ name: name.trim(), description: description.trim(), color, icon });
      onClose();
    },
    [name, description, color, icon, onSubmit, onClose]
  );

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative bg-[#16162a] border border-[#ff2d95]/30 rounded-2xl p-6 w-full max-w-md mx-4 shadow-[0_0_40px_rgba(255,45,149,0.15)]">
        {/* Close button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-[#8888aa] hover:text-[#e0e0ff] transition-colors"
          aria-label="Close modal"
        >
          <X className="w-5 h-5" />
        </button>

        <h2
          className="text-xl font-bold text-[#e0e0ff] mb-5"
          style={{ textShadow: "0 0 10px rgba(0, 240, 255, 0.3)" }}
        >
          {initialData ? "Edit Collection" : "New Collection"}
        </h2>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {/* Name */}
          <div>
            <label className="block text-xs text-[#8888aa] mb-1.5">Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="My Collection"
              required
              className="w-full bg-[#0a0a14] border border-[#ff2d95]/20 rounded-lg px-3 py-2 text-sm text-[#e0e0ff] placeholder-[#8888aa]/50 outline-none focus:border-[#00f0ff]/50 focus:shadow-[0_0_12px_rgba(0,240,255,0.15)] transition-all"
            />
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs text-[#8888aa] mb-1.5">
              Description
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What is this collection for?"
              rows={2}
              className="w-full bg-[#0a0a14] border border-[#ff2d95]/20 rounded-lg px-3 py-2 text-sm text-[#e0e0ff] placeholder-[#8888aa]/50 outline-none focus:border-[#00f0ff]/50 focus:shadow-[0_0_12px_rgba(0,240,255,0.15)] transition-all resize-none"
            />
          </div>

          {/* Color picker */}
          <div>
            <label className="block text-xs text-[#8888aa] mb-1.5">
              Accent Color
            </label>
            <div className="flex gap-2 flex-wrap">
              {PRESET_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`w-8 h-8 rounded-lg border-2 transition-all ${
                    color === c
                      ? "scale-110 border-white/60"
                      : "border-transparent hover:scale-105"
                  }`}
                  style={{ backgroundColor: c }}
                  aria-label={`Color ${c}`}
                />
              ))}
            </div>
          </div>

          {/* Icon picker */}
          <div>
            <label className="block text-xs text-[#8888aa] mb-1.5">
              Icon (optional)
            </label>
            <div className="flex gap-2 flex-wrap">
              {PRESET_ICONS.map((i) => (
                <button
                  key={i || "none"}
                  type="button"
                  onClick={() => setIcon(i)}
                  className={`w-8 h-8 rounded-lg border text-sm flex items-center justify-center transition-all ${
                    icon === i
                      ? "border-[#00f0ff]/50 bg-[#00f0ff]/10"
                      : "border-[#ff2d95]/20 hover:border-[#ff2d95]/40"
                  }`}
                >
                  {i || "---"}
                </button>
              ))}
            </div>
          </div>

          {/* Submit */}
          <button
            type="submit"
            className="mt-2 w-full py-2.5 rounded-lg bg-[#ff2d95]/15 border border-[#ff2d95]/40 text-[#ff2d95] font-semibold text-sm hover:bg-[#ff2d95]/25 hover:shadow-[0_0_20px_rgba(255,45,149,0.3)] transition-all duration-300"
          >
            {initialData ? "Save Changes" : "Create Collection"}
          </button>
        </form>
      </div>
    </div>
  );
}
