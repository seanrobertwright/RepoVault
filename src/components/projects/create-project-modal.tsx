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
import { errorMessage } from "@/lib/errors";

/** The project as `POST /api/projects` returns it. */
export interface CreatedProject {
  id: string;
  name: string;
  description: string | null;
  isPinned?: boolean;
  isArchived?: boolean;
  updatedAt?: string;
}

interface CreateProjectModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (project: CreatedProject) => void;
  quickCreate?: boolean;
}

export function CreateProjectModal({
  open,
  onClose,
  onCreated,
  quickCreate = false,
}: CreateProjectModalProps) {
  const formId = useId();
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
      } catch (err) {
        setError(errorMessage(err, "Something went wrong"));
      } finally {
        setSubmitting(false);
      }
    },
    [name, description, quickCreate, onCreated, onClose]
  );

  return (
    <Dialog open={open} onOpenChange={(isOpen) => { if (!isOpen) onClose(); }}>
      <DialogContent showCloseButton>
        <DialogHeader>
          <DialogTitle>New Project</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {/* Name */}
          <div>
            <label htmlFor={`${formId}-name`} className="block text-xs text-muted-foreground mb-1.5">
              Name <span className="text-destructive">*</span>
            </label>
            <input id={`${formId}-name`}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="My Project"
              required
              autoFocus
              className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm text-foreground placeholder-muted-foreground/50 outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20 transition-all"
            />
          </div>

          {/* Description (hidden in quickCreate mode) */}
          {!quickCreate && (
            <div>
              <label htmlFor={`${formId}-description`} className="block text-xs text-muted-foreground mb-1.5">
                Description <span className="text-destructive">*</span>
              </label>
              <textarea id={`${formId}-description`}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What is this project about?"
                rows={3}
                required
                className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm text-foreground placeholder-muted-foreground/50 outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20 transition-all resize-none"
              />
            </div>
          )}

          {/* Error */}
          {error && (
            <p className="text-xs text-destructive">{error}</p>
          )}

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
              disabled={submitting || !name.trim()}
            >
              {submitting ? "Creating..." : "Create Project"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
