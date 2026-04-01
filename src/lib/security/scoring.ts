import type { SeverityCounts, ReportGrade, ReportRecommendation } from "./types";

const WEIGHTS = {
  critical: 20,
  high: 8,
  medium: 3,
  low: 1,
  info: 0,
} as const;

export function calculateScore(counts: SeverityCounts): number {
  const deductions =
    counts.critical * WEIGHTS.critical +
    counts.high * WEIGHTS.high +
    counts.medium * WEIGHTS.medium +
    counts.low * WEIGHTS.low;

  return Math.max(0, 100 - deductions);
}

export function deriveGrade(score: number, counts: SeverityCounts): ReportGrade {
  if (score < 50 || counts.critical > 0) return "critical";
  if (score < 80 || counts.high > 0 || counts.medium >= 5) return "warning";
  return "healthy";
}

export function deriveRecommendation(grade: ReportGrade): {
  recommendation: ReportRecommendation;
  reason: string;
} {
  switch (grade) {
    case "critical":
      return { recommendation: "reject", reason: "Critical security issues found — immediate action required" };
    case "warning":
      return { recommendation: "review", reason: "Security concerns detected — manual review recommended" };
    case "healthy":
      return { recommendation: "approve", reason: "No significant security issues detected" };
  }
}
