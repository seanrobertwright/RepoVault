"use client";

import { useState, useEffect, useCallback, useId } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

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
  const formId = useId();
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

  return (
    <Dialog open={open} onOpenChange={(isOpen) => { if (!isOpen) onClose(); }}>
      <DialogContent showCloseButton>
        <DialogHeader>
          <DialogTitle>
            {initialData ? "Edit Collection" : "New Collection"}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {/* Name */}
          <div>
            <label htmlFor={`${formId}-name`} className="block text-xs text-muted-foreground mb-1.5">Name</label>
            <input id={`${formId}-name`}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="My Collection"
              required
              className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm text-foreground placeholder-muted-foreground/50 outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20 transition-all"
            />
          </div>

          {/* Description */}
          <div>
            <label htmlFor={`${formId}-description`} className="block text-xs text-muted-foreground mb-1.5">
              Description
            </label>
            <textarea id={`${formId}-description`}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What is this collection for?"
              rows={2}
              className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm text-foreground placeholder-muted-foreground/50 outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20 transition-all resize-none"
            />
          </div>

          {/* Color picker */}
          <div>
            <div id={`${formId}-color`} className="block text-xs text-muted-foreground mb-1.5">
              Accent Color
            </div>
            <div className="flex gap-2 flex-wrap" role="group" aria-labelledby={`${formId}-color`}>
              {PRESET_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`w-8 h-8 rounded-lg border-2 transition-all ${
                    color === c
                      ? "scale-110 border-foreground/60"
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
            <div id={`${formId}-icon`} className="block text-xs text-muted-foreground mb-1.5">
              Icon (optional)
            </div>
            <div className="flex gap-2 flex-wrap" role="group" aria-labelledby={`${formId}-icon`}>
              {PRESET_ICONS.map((i) => (
                <button
                  key={i || "none"}
                  type="button"
                  onClick={() => setIcon(i)}
                  className={`w-8 h-8 rounded-lg border text-sm flex items-center justify-center transition-all ${
                    icon === i
                      ? "border-primary/50 bg-primary/10"
                      : "border-border hover:border-muted-foreground/40"
                  }`}
                >
                  {i || "---"}
                </button>
              ))}
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={!name.trim()}
            >
              {initialData ? "Save Changes" : "Create Collection"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
