"use client";

interface MilestoneBadgeProps {
  title: string;
  openIssues: number;
  closedIssues: number;
}

export function MilestoneBadge({ title, openIssues, closedIssues }: MilestoneBadgeProps) {
  const total = openIssues + closedIssues;
  const percentage = total > 0 ? (closedIssues / total) * 100 : 0;

  return (
    <div className="inline-flex flex-col gap-1">
      <span className="text-xs font-medium text-[#e0e0ff]">{title}</span>
      <div className="w-full h-1.5 rounded-full bg-[#2a2a3a] overflow-hidden">
        <div
          className="h-full rounded-full bg-[#39ff14] transition-all"
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
}
