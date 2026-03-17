"use client";

export type RepoStatus = "using" | "evaluating" | "planned" | "deprecated";

export const STATUS_CONFIG: Record<
  RepoStatus,
  { emoji: string; label: string; color: string }
> = {
  using: { emoji: "\u2705", label: "Using", color: "#39ff14" },
  evaluating: { emoji: "\ud83d\udd0d", label: "Evaluating", color: "#00f0ff" },
  planned: { emoji: "\ud83d\udccb", label: "Planned", color: "#b44dff" },
  deprecated: { emoji: "\u26a0\ufe0f", label: "Deprecated", color: "#ff6e27" },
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
