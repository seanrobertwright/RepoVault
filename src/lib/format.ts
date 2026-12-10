/**
 * Shared formatting utilities.
 *
 * timeAgo     — "3h ago", "2d ago"            (short labels, string|Date input)
 * timeAgoLong — "3 hours ago", "2 days ago"   (long labels with plurals, string|Date input)
 * formatDate     — "Jun 1, 2026"             (local time zone, string|Date input)
 * formatDateTime — "Jun 1, 2026, 02:30 PM"   (local time zone, string|Date input)
 * formatCount — "1.2k", "3.5M"               (compact number)
 */

const SHORT_INTERVALS: [string, number][] = [
  ["y", 31536000],
  ["mo", 2592000],
  ["d", 86400],
  ["h", 3600],
  ["m", 60],
];

const LONG_INTERVALS: [string, number][] = [
  ["year", 31536000],
  ["month", 2592000],
  ["day", 86400],
  ["hour", 3600],
  ["minute", 60],
];

function toSeconds(date: string | Date): number {
  const ms = typeof date === "string" ? new Date(date).getTime() : date.getTime();
  return Math.floor((Date.now() - ms) / 1000);
}

/** Short relative time: "3h ago", "2d ago", "just now" */
export function timeAgo(date: string | Date): string {
  const seconds = toSeconds(date);
  for (const [label, s] of SHORT_INTERVALS) {
    const count = Math.floor(seconds / s);
    if (count >= 1) return `${count}${label} ago`;
  }
  return "just now";
}

/** Long relative time: "3 hours ago", "2 days ago", "just now" */
export function timeAgoLong(date: string | Date): string {
  const seconds = toSeconds(date);
  for (const [label, s] of LONG_INTERVALS) {
    const count = Math.floor(seconds / s);
    if (count >= 1) return `${count} ${label}${count > 1 ? "s" : ""} ago`;
  }
  return "just now";
}

const DATE_FORMAT = { month: "short", day: "numeric", year: "numeric" } as const;

/** Date in the local time zone: "Jun 1, 2026" */
export function formatDate(date: string | Date): string {
  return new Date(date).toLocaleDateString("en-US", DATE_FORMAT);
}

/** Date and time in the local time zone: "Jun 1, 2026, 02:30 PM" */
export function formatDateTime(date: string | Date): string {
  return new Date(date).toLocaleDateString("en-US", { ...DATE_FORMAT, hour: "2-digit", minute: "2-digit" });
}

/** Compact number: 1200 → "1.2k", 2500000 → "2.5M" */
export function formatCount(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return n.toString();
}
