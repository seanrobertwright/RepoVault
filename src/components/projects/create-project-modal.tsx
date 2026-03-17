"use client";

import { useState, useEffect, useCallback } from "react";
import { X } from "lucide-react";

interface CreateProjectModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (project: any) => void;
  quickCreate?: boolean;
}

export function CreateProjectModal({
  open,
  onClose,
  onCreated,
  quickCreate = false,
}: CreateProjectModalProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName("");
      setDescription("");
      setError(null);
    }
  }, [open]);

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!name.trim()) return;
      setSubmitting(true);
      setError(null);

      try {
        const res = await fetch("/api/projects", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: name.trim(),
            description: quickCreate ? undefined : description.trim() || undefined,
          }),
        });

        if (!res.ok) {
          const data = await res.json();
          throw new Error(data.error || "Failed to create project");
        }

        const project = await res.json();
        onCreated(project);
        onClose();
      } catch (err: any) {
        setError(err.message || "Something went wrong");
      } finally {
        setSubmitting(false);
      }
    },
    [name, description, quickCreate, onCreated, onClose]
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
          New Project
        </h2>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {/* Name */}
          <div>
            <label className="block text-xs text-[#8888aa] mb-1.5">
              Name <span className="text-[#ff2d95]">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="My Project"
              required
              autoFocus
              className="w-full bg-[#0a0a14] border border-[#ff2d95]/20 rounded-lg px-3 py-2 text-sm text-[#e0e0ff] placeholder-[#8888aa]/50 outline-none focus:border-[#00f0ff]/50 focus:shadow-[0_0_12px_rgba(0,240,255,0.15)] transition-all"
            />
          </div>

          {/* Description (hidden in quickCreate mode) */}
          {!quickCreate && (
            <div>
              <label className="block text-xs text-[#8888aa] mb-1.5">
                Description <span className="text-[#ff2d95]">*</span>
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What is this project about?"
                rows={3}
                required
                className="w-full bg-[#0a0a14] border border-[#ff2d95]/20 rounded-lg px-3 py-2 text-sm text-[#e0e0ff] placeholder-[#8888aa]/50 outline-none focus:border-[#00f0ff]/50 focus:shadow-[0_0_12px_rgba(0,240,255,0.15)] transition-all resize-none"
              />
            </div>
          )}

          {/* Error */}
          {error && (
            <p className="text-xs text-[#ff2d95]">{error}</p>
          )}

          {/* Submit */}
          <button
            type="submit"
            disabled={submitting || !name.trim()}
            className="mt-1 w-full py-2.5 rounded-lg bg-[#ff2d95]/15 border border-[#ff2d95]/40 text-[#ff2d95] font-semibold text-sm hover:bg-[#ff2d95]/25 hover:shadow-[0_0_20px_rgba(255,45,149,0.3)] transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting ? "Creating..." : "Create Project"}
          </button>
        </form>
      </div>
    </div>
  );
}
