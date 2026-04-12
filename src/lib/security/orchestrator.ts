import { prisma } from "@/lib/prisma";
import { cloneToQuarantine, cleanupQuarantine } from "./clone";
import { getLocalScanner, getGitHubScanner } from "./scanners";
import { calculateScore, deriveGrade, deriveRecommendation, calculateReviewedScore } from "./scoring";
import { SCAN_TESTS, MAX_FINDINGS } from "./types";
import type { Finding, SeverityCounts } from "./types";

interface OrchestratorInput {
  reportId: string;
  repoUrl: string;
  repoName: string;
  isExternal: boolean;
  selectedTests: string[];
  userId: string;
  octokit?: unknown; // Octokit instance for GitHub scans
}

const TEST_TIMEOUT = 5 * 60 * 1000; // 5 minutes per test

export async function runScanOrchestrator(input: OrchestratorInput): Promise<void> {
  const startTime = Date.now();
  let quarantineDir: string | null = null;

  try {
    // Mark as running
    await prisma.securityReport.update({
      where: { id: input.reportId },
      data: { status: "running" },
    });

    const allFindings: Finding[] = [];
    let completedTests = 0;
    const totalTests = input.selectedTests.length;
    const testResults: Record<string, boolean> = {};

    // Split tests into local and github groups
    const localTests = input.selectedTests.filter((id) => getLocalScanner(id));
    const githubTests = input.selectedTests.filter((id) => getGitHubScanner(id));

    // Clone repo for local scans
    if (localTests.length > 0) {
      quarantineDir = await cloneToQuarantine(input.repoUrl);
    }

    // Parse owner/repo for GitHub scans
    const [owner, repo] = input.repoName.split("/");

    // Run local and GitHub scans in parallel groups
    const runLocalScans = async () => {
      for (const testId of localTests) {
        const scanner = getLocalScanner(testId);
        if (!scanner || !quarantineDir) continue;
        try {
          const findings = await Promise.race([
            scanner(quarantineDir),
            new Promise<Finding[]>((_, reject) =>
              setTimeout(() => reject(new Error(`Scan ${testId} timed out`)), TEST_TIMEOUT)
            ),
          ]);
          allFindings.push(...findings);
          const hasFail = findings.some((f) => f.severity === "critical" || f.severity === "high");
          testResults[testId] = !hasFail;
        } catch {
          testResults[testId] = false;
        }
        completedTests++;
        await updateProgress(input.reportId, completedTests, totalTests);
      }
    };

    const runGitHubScans = async () => {
      for (const testId of githubTests) {
        const scanner = getGitHubScanner(testId);
        if (!scanner) continue;
        if (!input.octokit || input.isExternal) {
          allFindings.push({
            testId, testName: SCAN_TESTS.find((t) => t.id === testId)?.name || testId,
            severity: "info",
            message: input.isExternal
              ? "GitHub API scan skipped for external repository"
              : "GitHub API scan requires authenticated access",
          });
          testResults[testId] = true;
          completedTests++;
          await updateProgress(input.reportId, completedTests, totalTests);
          continue;
        }
        try {
          const findings = await (scanner as (...args: unknown[]) => Promise<Finding[]>)(input.octokit, owner, repo);
          allFindings.push(...findings);
          const hasFail = findings.some((f: Finding) => f.severity === "critical" || f.severity === "high");
          testResults[testId] = !hasFail;
        } catch {
          testResults[testId] = false;
        }
        completedTests++;
        await updateProgress(input.reportId, completedTests, totalTests);
      }
    };

    await Promise.all([runLocalScans(), runGitHubScans()]);

    // Calculate results
    const severityCounts = countSeverities(allFindings);
    const score = calculateScore(severityCounts);
    const grade = deriveGrade(score, severityCounts);
    const { recommendation, reason } = deriveRecommendation(grade);
    const testsPassed = Object.values(testResults).filter(Boolean).length;
    const testsFailed = Object.values(testResults).filter((v) => !v).length;

    // Cap findings
    const cappedFindings = capFindings(allFindings);

    // Carry forward previous dismissals
    const withDismissals = await carryForwardDismissals(
      cappedFindings,
      input.repoName,
      input.userId,
      input.reportId
    );

    // Calculate reviewed score if any dismissals were carried forward
    const reviewed = calculateReviewedScore(withDismissals);

    // Find top concern
    const topConcern = findTopConcern(withDismissals);

    // Mark complete
    await prisma.securityReport.update({
      where: { id: input.reportId },
      data: {
        status: "completed",
        score,
        grade,
        recommendation,
        recommendationReason: reason,
        topConcern,
        severityCounts: JSON.stringify(severityCounts),
        testsPassed,
        testsFailed,
        completedTests: totalTests,
        duration: Date.now() - startTime,
        findings: JSON.stringify(withDismissals),
        reviewedScore: reviewed?.reviewedScore ?? null,
        reviewedGrade: reviewed?.reviewedGrade ?? null,
      },
    });
  } catch (err) {
    await prisma.securityReport.update({
      where: { id: input.reportId },
      data: {
        status: "failed",
        duration: Date.now() - startTime,
        recommendationReason: err instanceof Error ? err.message : "Unknown error",
      },
    });
  } finally {
    if (quarantineDir) {
      await cleanupQuarantine(quarantineDir).catch(() => {});
    }
  }
}

async function updateProgress(reportId: string, completed: number, total: number) {
  await prisma.securityReport.update({
    where: { id: reportId },
    data: { completedTests: completed },
  });
}

function countSeverities(findings: Finding[]): SeverityCounts {
  const counts: SeverityCounts = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const f of findings) counts[f.severity]++;
  return counts;
}

function capFindings(findings: Finding[]): Finding[] {
  if (findings.length <= MAX_FINDINGS) return findings;
  const severityOrder = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };
  const sorted = [...findings].sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);
  const capped = sorted.slice(0, MAX_FINDINGS - 1);
  capped.push({
    testId: "system",
    testName: "System",
    severity: "info",
    message: `Findings capped at ${MAX_FINDINGS}. ${findings.length - MAX_FINDINGS} additional findings were omitted.`,
  });
  return capped;
}

function findTopConcern(findings: Finding[]): string | null {
  const severityOrder = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };
  const sorted = [...findings].sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);
  return sorted[0]?.message || null;
}

/**
 * Carry forward dismissed findings from the most recent completed report
 * for the same repo. Matches on testId + file + message (strict).
 */
async function carryForwardDismissals(
  findings: Finding[],
  repoName: string,
  userId: string,
  currentReportId: string
): Promise<Finding[]> {
  try {
    const previousReport = await prisma.securityReport.findFirst({
      where: {
        repoName,
        userId,
        status: "completed",
        id: { not: currentReportId },
      },
      orderBy: { createdAt: "desc" },
      select: { id: true, findings: true },
    });

    if (!previousReport?.findings) return findings;

    const previousFindings: Finding[] = JSON.parse(previousReport.findings);
    const dismissed = previousFindings.filter((f) => f.status === "dismissed");
    if (dismissed.length === 0) return findings;

    // Build lookup key for dismissed findings
    const dismissedKeys = new Map<string, Finding>();
    for (const f of dismissed) {
      const key = `${f.testId}|${f.file ?? ""}|${f.message}`;
      dismissedKeys.set(key, f);
    }

    // Apply to current findings
    return findings.map((f) => {
      const key = `${f.testId}|${f.file ?? ""}|${f.message}`;
      const prev = dismissedKeys.get(key);
      if (prev) {
        return {
          ...f,
          status: "dismissed" as const,
          reviewNote: prev.reviewNote,
          reviewedAt: prev.reviewedAt,
          dismissedFrom: "auto" as const,
          previousReportId: previousReport.id,
        };
      }
      return f;
    });
  } catch {
    // Don't fail the scan if dismissal carry-forward errors
    return findings;
  }
}
