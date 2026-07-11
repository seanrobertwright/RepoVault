"use client";

import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  CommitDetailContent,
  type DrawerClassification,
} from "./commit-detail-content";

export type { DrawerClassification };

export interface CommitDrawerProps {
  owner: string;
  name: string;
  /** The active full sha (from the url-state resolve), or null when closed. */
  sha: string | null;
  classification: DrawerClassification | null;
  aiExplanationsEnabled: boolean;
  parents: string[];
  onOpenChange: (open: boolean) => void;
  onSelectSha: (sha: string) => void;
}

/**
 * Narrow-screen slide-in commit detail drawer (DRAWER-01..05, 07, 09).
 *
 * A thin `Sheet` wrapper (Radix Dialog `side="right"` — Esc + focus-trap native,
 * DRAWER-05) around the shared {@link CommitDetailContent}. On wide screens the
 * SAME content is docked in place by {@link CommitDetailDock} (24-12); the panel
 * picks which by its container width.
 */
export function CommitDrawer({
  owner,
  name,
  sha,
  classification,
  aiExplanationsEnabled,
  parents,
  onOpenChange,
  onSelectSha,
}: CommitDrawerProps) {
  return (
    <Sheet
      open={!!sha}
      onOpenChange={(open) => {
        if (!open) onOpenChange(false);
      }}
    >
      {sha && (
        <SheetContent
          side="right"
          className="overflow-y-auto p-0 pt-4 sm:max-w-xl"
          data-testid="commit-drawer"
        >
          {/* Radix Dialog requires a title for a11y; the visible header lives in
              CommitDetailContent, so this one is screen-reader-only. */}
          <SheetHeader className="sr-only">
            <SheetTitle>Commit details</SheetTitle>
          </SheetHeader>
          <CommitDetailContent
            owner={owner}
            name={name}
            sha={sha}
            classification={classification}
            aiExplanationsEnabled={aiExplanationsEnabled}
            parents={parents}
            onSelectSha={onSelectSha}
          />
        </SheetContent>
      )}
    </Sheet>
  );
}
