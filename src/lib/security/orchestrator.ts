import { prisma } from "@/lib/prisma";
import { cloneToQuarantine, cleanupQuarantine } from "./clone";
import { getLocalScanner, getGitHubScanner } from "./scanners";
import { calculateScore, deriveGrade, deriveRecommendation, calculateReviewedScore } from "./scoring";
import { SCAN_TESTS, MAX_FINDINGS } from "./types";
import type { Finding, SeverityCounts } from "./types";
import { logger } from "@/lib/logger";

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

    logger.info("scan_started", {
      reportId: input.reportId,
      repoName: input.repoName,
      tests: input.selectedTests,
    });

    const allFindings: Finding[] = [];
    let completedTests = 0;
    const totalTests = input.selectedTests.length;
    const testResults: Record<string, boolean> = {};

    // Split tests into local and github groups
    const localTests = input.selectedTests.filter((id) => getLocalScanner(id));
    const githubTests = input.selectedTests.filter((id) => getGitHubScanner(id));

    // Bug 5 fix: detect invalid test IDs that match neither scanner
    const unmatchedTests = input.selectedTests.filter(
      (id) => !getLocalScanner(id) && !getGitHubScanner(id)
    );
    for (const testId of unmatchedTests) {
      logger.warn("scan_unknown_test", { reportId: input.reportId, testId });
      allFindings.push({
        testId,
        testName: testId,
        severity: "high",
        message: `Unknown scan test "${testId}" — this test does not exist and was not executed`,
      });
      testResults[testId] = false;
      completedTests++;
      await updateProgress(input.reportId, completedTests, totalTests);
    }

    // Clone repo for local scans
    if (localTests.length > 0) {
      try {
        quarantineDir = await cloneToQuarantine(input.repoUrl);
        logger.info("clone_ok", { reportId: input.reportId, repoUrl: input.repoUrl });
      } catch (cloneErr) {
        const cloneMsg = cloneErr instanceof Error ? cloneErr.message : String(cloneErr);
        logger.error("clone_failed", { reportId: input.reportId, error: cloneMsg });
        // Mark all local tests as failed with diagnostic finding
        for (const testId of localTests) {
          const testName = SCAN_TESTS.find((t) => t.id === testId)?.name || testId;
          allFindings.push({
            testId,
            testName,
            severity: "high",
            message: `Scan skipped — clone failed: ${cloneMsg}`,
            remediation: cloneMsg.includes("git: not found")
              ? "The git binary is not installed in the container. Install git in Dockerfile.app."
              : "Check that the repository URL is accessible and try again.",
          });
          testResults[testId] = false;
          completedTests++;
          await updateProgress(input.reportId, completedTests, totalTests);
        }
      }
    }

    // Bug 7 fix: validate owner/repo split
    const repoNameParts = input.repoName.split("/");
    const owner = repoNameParts[0];
    const repo = repoNameParts[1];
    const validRepoName = repoNameParts.length === 2 && owner && repo;

    // Run local and GitHub scans in parallel groups
    const runLocalScans = async () => {
      for (const testId of localTests) {
        const scanner = getLocalScanner(testId);
        if (!scanner || !quarantineDir) continue;
        const testName = SCAN_TESTS.find((t) => t.id === testId)?.name || testId;
        const testStart = Date.now();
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
          logger.info("scan_test_done", {
            reportId: input.reportId, testId, passed: !hasFail,
            findingCount: findings.length, durationMs: Date.now() - testStart,
          });
        } catch (err) {
          // Bug 3 fix: push error finding instead of swallowing
          const errMsg = err instanceof Error ? err.message : String(err);
          logger.error("scan_test_error", { reportId: input.reportId, testId, error: errMsg });
          allFindings.push({
            testId, testName, severity: "high",
            message: `Scanner error: ${errMsg}`,
            remediation: "This scan encountered an internal error. Try re-running the report.",
          });
          testResults[testId] = false;
        }
        completedTests++;
        await updateProgress(input.reportId, completedTests, totalTests);
      }
    };

    const runGitHubScans = async () => {
      // Bug 7 fix: skip GitHub scans if repo name is invalid
      if (!validRepoName && githubTests.length > 0) {
        logger.warn("scan_invalid_repo_name", {
          reportId: input.reportId, repoName: input.repoName,
        });
        for (const testId of githubTests) {
          const testName = SCAN_TESTS.find((t) => t.id === testId)?.name || testId;
          allFindings.push({
            testId, testName, severity: "high",
            message: `GitHub scan skipped — invalid repository name "${input.repoName}" (expected "owner/repo")`,
          });
          testResults[testId] = false;
          completedTests++;
          await updateProgress(input.reportId, completedTests, totalTests);
        }
        return;
      }

      for (const testId of githubTests) {
        const scanner = getGitHubScanner(testId);
        if (!scanner) continue;
        const testName = SCAN_TESTS.find((t) => t.id === testId)?.name || testId;
        // Bug 2 fix: mark skipped scans as FAILED, not passed
        if (!input.octokit || input.isExternal) {
          allFindings.push({
            testId, testName,
            severity: "medium",
            message: input.isExternal
              ? "GitHub API scan skipped for external repository"
              : "GitHub API scan requires authenticated access — results may be incomplete",
          });
          testResults[testId] = false;
          completedTests++;
          await updateProgress(input.reportId, completedTests, totalTests);
          continue;
        }
        const testStart = Date.now();
        try {
          const findings = await (scanner as (...args: unknown[]) => Promise<Finding[]>)(input.octokit, owner, repo);
          allFindings.push(...findings);
          const hasFail = findings.some((f: Finding) => f.severity === "critical" || f.severity === "high");
          testResults[testId] = !hasFail;
          logger.info("scan_test_done", {
            reportId: input.reportId, testId, passed: !hasFail,
            findingCount: findings.length, durationMs: Date.now() - testStart,
          });
        } catch (err) {
          // Bug 3 fix: push error finding instead of swallowing
          const errMsg = err instanceof Error ? err.message : String(err);
          logger.error("scan_test_error", { reportId: input.reportId, testId, error: errMsg });
          allFindings.push({
            testId, testName, severity: "high",
            message: `GitHub API scanner error: ${errMsg}`,
            remediation: "Check repository permissions and try again.",
          });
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
