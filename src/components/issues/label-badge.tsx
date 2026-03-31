"use client";

interface LabelBadgeProps {
  name: string;
  color: string; // 6-char hex without #
}

function getContrastText(hexColor: string): string {
  const r = parseInt(hexColor.substring(0, 2), 16);
  const g = parseInt(hexColor.substring(2, 4), 16);
  const b = parseInt(hexColor.substring(4, 6), 16);
  const luminance = (r * 299 + g * 587 + b * 114) / 1000;
  return luminance > 128 ? "var(--background)" : "var(--foreground)";
}

export function LabelBadge({ name, color }: LabelBadgeProps) {
  const bgColor = `#${color}`;
  const textColor = getContrastText(color);

  return (
    <span
      className="inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-full whitespace-nowrap"
      style={{
        backgroundColor: bgColor,
        color: textColor,
      }}
    >
      {name}
    </span>
  );
}
