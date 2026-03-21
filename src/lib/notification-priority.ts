export type NotificationPriority = "urgent" | "high" | "normal" | "low";

const PRIORITY_ORDER: Record<NotificationPriority, number> = {
  urgent: 0,
  high: 1,
  normal: 2,
  low: 3,
};

const URGENT_REASONS = new Set(["review_requested", "security_alert"]);
const HIGH_REASONS = new Set(["mention", "assign", "author"]);
const NORMAL_REASONS = new Set([
  "subscribed",
  "comment",
  "state_change",
  "team_mention",
]);

export function getNotificationPriority(reason: string): NotificationPriority {
  if (URGENT_REASONS.has(reason)) return "urgent";
  if (HIGH_REASONS.has(reason)) return "high";
  if (NORMAL_REASONS.has(reason)) return "normal";
  return "low";
}

export function sortByPriority<
  T extends { priority: NotificationPriority; updated_at: string }
>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const priorityDiff = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
    if (priorityDiff !== 0) return priorityDiff;
    return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
  });
}
