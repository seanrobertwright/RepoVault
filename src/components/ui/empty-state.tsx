import type { LucideIcon } from "lucide-react";

import { Button } from "@/components/ui/button";

interface EmptyStateAction {
  label: string;
  onClick: () => void;
}

interface EmptyStateProps {
  /** A lucide-react icon component supplied by the caller. */
  icon: LucideIcon;
  /** Sentence-case title describing the empty state. */
  title: string;
  /** One-line explainer of what this surface does / the next step. */
  description: string;
  /** Primary call-to-action (always rendered). */
  primaryAction: EmptyStateAction;
  /** Optional secondary action (rendered only when provided). */
  secondaryAction?: EmptyStateAction;
}

/**
 * Shared empty-state card: icon + title + one-line explainer + a primary
 * action (and an optional secondary action). Presentation-only — it invokes
 * caller-supplied handlers and adds no data path of its own.
 */
export function EmptyState({
  icon: Icon,
  title,
  description,
  primaryAction,
  secondaryAction,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-20 text-center">
      <div className="w-16 h-16 mb-4 rounded-full bg-card border border-border flex items-center justify-center">
        <Icon className="w-7 h-7 text-muted-foreground/60" />
      </div>
      <h3 className="text-foreground font-semibold text-lg mb-1">{title}</h3>
      <p className="text-muted-foreground text-sm max-w-sm mb-5">
        {description}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button size="lg" onClick={primaryAction.onClick}>
          {primaryAction.label}
        </Button>
        {secondaryAction && (
          <Button size="lg" variant="outline" onClick={secondaryAction.onClick}>
            {secondaryAction.label}
          </Button>
        )}
      </div>
    </div>
  );
}
