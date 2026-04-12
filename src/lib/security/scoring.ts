import type { SeverityCounts, ReportGrade, ReportRecommendation, Finding } from "./types";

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

/**
 * Recalculate score and grade excluding dismissed findings.
 * Returns null if no findings have been reviewed (no reviewed score needed).
 */
export function calculateReviewedScore(findings: Finding[]): {
  reviewedScore: number;
  reviewedGrade: ReportGrade;
} | null {
  const hasReviewed = findings.some((f) => f.status === "dismissed" || f.status === "acknowledged");
  if (!hasReviewed) return null;

  const counts: SeverityCounts = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const f of findings) {
    if (f.status !== "dismissed") {
      counts[f.severity]++;
    }
  }

  const reviewedScore = calculateScore(counts);
  const reviewedGrade = deriveGrade(reviewedScore, counts);
  return { reviewedScore, reviewedGrade };
}
