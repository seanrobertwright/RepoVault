import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import type { Finding } from "./types";

/** Findings with the same key are the same problem in the same file, on any line. */
function groupByProblem(findings: Finding[]): Map<string, Finding[]> {
  const groups = new Map<string, Finding[]>();
  for (const finding of findings) {
    const key = problemKey(finding);
    const group = groups.get(key);
    if (group) group.push(finding);
    else groups.set(key, [finding]);
  }
  return groups;
}

const problemKey = ({ testId, file, message }: Finding) => JSON.stringify([testId, file ?? "", message]);
const isDismissed = ({ status }: Finding) => status === "dismissed";
/** Reviewed and not dismissed. A finding that nobody reviewed has no status. */
const isReopened = ({ status }: Finding) => status === "open" || status === "acknowledged";
const linesOf = (group: Finding[]) => group.map(({ line }) => line ?? 0).sort((a, b) => a - b).join();

/**
 * The dismissals of an earlier report, applied to new findings with the same problem and file.
 * A finding that the user reopened isn't dismissed again. Only its line tells it apart from
 * dismissed ones like it, so once their lines change, none of them is dismissed.
 */
function applyDismissals(findings: Finding[], earlier: { id: string; findings: Finding[] }): Finding[] {
  const before = groupByProblem(earlier.findings);
  const dismissals = new Map<Finding, Finding>();
  const keptOpen = new Set<Finding>();

  for (const [key, group] of groupByProblem(findings)) {
    const earlierGroup = before.get(key) ?? [];
    const anyDismissal = earlierGroup.find(isDismissed);
    if (!anyDismissal) continue;
    if (earlierGroup.some(isReopened) && linesOf(group) !== linesOf(earlierGroup)) continue;

    for (const finding of group) {
      const onSameLine = earlierGroup.filter(({ line }) => line === finding.line);
      if (onSameLine.some(isReopened)) keptOpen.add(finding);
      else dismissals.set(finding, onSameLine.find(isDismissed) ?? anyDismissal);
    }
  }

  return findings.map((finding) => {
    // The status tells the scan after this one that the user reopened it.
    if (keptOpen.has(finding)) return { ...finding, status: "open" };
    const dismissal = dismissals.get(finding);
    if (!dismissal) return finding;
    return {
      ...finding,
      status: "dismissed",
      reviewNote: dismissal.reviewNote,
      reviewedAt: dismissal.reviewedAt,
      dismissedFrom: "auto",
      previousReportId: earlier.id,
    };
  });
}

/**
 * Carries dismissals forward from the user's latest other completed report of the same repo.
 * If that fails, the findings stay as they are, because the scan itself worked.
 */
export async function carryForwardDismissals(
  findings: Finding[],
  report: { id: string; repoName: string; userId: string },
): Promise<Finding[]> {
  try {
    const earlier = await prisma.securityReport.findFirst({
      where: { repoName: report.repoName, userId: report.userId, status: "completed", id: { not: report.id } },
      orderBy: { createdAt: "desc" },
      select: { id: true, findings: true },
    });
    if (!earlier?.findings) return findings;
    return applyDismissals(findings, { id: earlier.id, findings: JSON.parse(earlier.findings) });
  } catch (error) {
    logger.warn("carry_forward_failed", {
      reportId: report.id,
      error: error instanceof Error ? error.message : String(error),
    });
    return findings;
  }
}
