"use client";

import { activateOnKey } from "@/lib/a11y";

interface TagBadgeProps {
  name: string;
  color: string;
  /** Optional count to display beside the name */
  count?: number;
  /** Clickable handler */
  onClick?: () => void;
  /** Show a remove button */
  onRemove?: () => void;
  /** Size variant */
  size?: "sm" | "md";
}

export function TagBadge({
  name,
  color,
  count,
  onClick,
  onRemove,
  size = "sm",
}: TagBadgeProps) {
  const sizeClasses =
    size === "md"
      ? "text-sm px-3 py-1.5 gap-2"
      : "text-xs px-2 py-0.5 gap-1.5";

  return (
    <span
      className={`inline-flex items-center rounded-full border transition-all duration-200 ${sizeClasses} ${
        onClick
          ? "cursor-pointer hover:shadow-[var(--glow-muted)]"
          : ""
      }`}
      style={{
        borderColor: `${color}40`,
        color: color,
        backgroundColor: `${color}10`,
      }}
      onClick={onClick}
      onKeyDown={onClick ? activateOnKey(onClick) : undefined}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
    >
      {/* Colored dot */}
      <span
        className="w-2 h-2 rounded-full shrink-0"
        style={{
          backgroundColor: color,
          boxShadow: `0 0 6px ${color}60`,
        }}
      />
      <span>{name}</span>
      {count !== undefined && (
        <span
          className="text-[10px] opacity-60 font-mono"
          style={{ color }}
        >
          {count}
        </span>
      )}
      {onRemove && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className="ml-0.5 opacity-50 hover:opacity-100 transition-opacity leading-none"
          aria-label={`Remove tag ${name}`}
        >
          x
        </button>
      )}
    </span>
  );
}
