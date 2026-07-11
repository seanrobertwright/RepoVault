"use client";

import { X } from "lucide-react";
import {
  CommitDetailContent,
  type DrawerClassification,
} from "./commit-detail-content";

export interface CommitDetailDockProps {
  owner: string;
  name: string;
  /** The active full sha (the dock only renders when this is set). */
  sha: string;
  classification: DrawerClassification | null;
  aiExplanationsEnabled: boolean;
  parents: string[];
  onClose: () => void;
  onSelectSha: (sha: string) => void;
}

/**
 * Wide-screen docked commit detail (24-12). Renders the SAME
 * {@link CommitDetailContent} as the narrow-screen `Sheet`, but as an in-layout
 * right rail beside the graph instead of a modal overlay — the panel chooses
 * between the two by its own container width, so this behaves correctly in both
 * the full-width route and the narrower slide-in pane.
 */
export function CommitDetailDock({
  owner,
  name,
  sha,
  classification,
  aiExplanationsEnabled,
  parents,
  onClose,
  onSelectSha,
}: CommitDetailDockProps) {
  return (
    <aside
      data-testid="commit-detail-dock"
      className="flex max-h-[600px] w-[360px] shrink-0 flex-col overflow-y-auto rounded-lg border border-border bg-[var(--background-card)]"
    >
      <div className="flex items-center justify-between px-4 pt-3">
        <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          Commit detail
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close commit detail"
          className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="size-4" />
        </button>
      </div>
      <CommitDetailContent
        owner={owner}
        name={name}
        sha={sha}
        classification={classification}
        aiExplanationsEnabled={aiExplanationsEnabled}
        parents={parents}
        onSelectSha={onSelectSha}
      />
    </aside>
  );
}
