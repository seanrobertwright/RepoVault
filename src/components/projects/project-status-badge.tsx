"use client";

export type RepoStatus = "using" | "evaluating" | "planned" | "deprecated";

export const STATUS_CONFIG: Record<
  RepoStatus,
  { emoji: string; label: string; color: string }
> = {
  using: { emoji: "\u2705", label: "Using", color: "var(--chart-5)" },
  evaluating: { emoji: "\ud83d\udd0d", label: "Evaluating", color: "var(--primary)" },
  planned: { emoji: "\ud83d\udccb", label: "Planned", color: "var(--ring)" },
  deprecated: { emoji: "\u26a0\ufe0f", label: "Deprecated", color: "var(--destructive)" },
};

export function ProjectStatusBadge({ status }: { status: RepoStatus }) {
  const config = STATUS_CONFIG[status];
  if (!config) return null;

  return (
    <span
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium"
      style={{
        border: `1px solid ${config.color}40`,
        backgroundColor: `${config.color}15`,
        color: config.color,
      }}
    >
      <span>{config.emoji}</span>
      {config.label}
    </span>
  );
}
