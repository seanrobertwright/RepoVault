import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { scanSkillAudit } from "@/lib/security/scanners/skill-audit";
import { calculateScore, deriveGrade, deriveRecommendation, calculateReviewedScore } from "@/lib/security/scoring";
import type { Finding, SeverityCounts } from "@/lib/security/types";
import { homedir } from "os";
import { join } from "path";
import { stat } from "fs/promises";

// Global skill directories to scan
const GLOBAL_SKILL_DIRS = [
  ".claude/skills",
  ".agents/skills",
  ".codex/skills",
  ".cursor/skills",
  ".config/opencode/skills",
  ".gemini",
];

async function dirExists(dirPath: string): Promise<boolean> {
  try {
    const s = await stat(dirPath);
    return s.isDirectory();
  } catch {
    return false;
  }
}

export async function POST() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userId = session.user.id;

  // Check concurrency — max 2 running reports
  const runningCount = await prisma.securityReport.count({
    where: {
      userId,
      status: { in: ["pending", "running"] },
    },
  });
  if (runningCount >= 2) {
    return NextResponse.json(
      { error: "Maximum concurrent scans reached. Wait for a scan to finish." },
      { status: 429 }
    );
  }

  const startTime = Date.now();
  const home = homedir();

  // Find which global skill directories exist
  const existingDirs: string[] = [];
  for (const dir of GLOBAL_SKILL_DIRS) {
    const fullPath = join(home, dir);
    if (await dirExists(fullPath)) {
      existingDirs.push(fullPath);
    }
  }

  // Create the report
  const report = await prisma.securityReport.create({
    data: {
      userId: userId,
      repoName: "Local Skills",
      repoUrl: home,
      isExternal: false,
      preset: "custom",
      selectedTests: JSON.stringify(["skill-audit"]),
      status: "running",
      totalTests: 1,
      completedTests: 0,
    },
  });

  // Run scan asynchronously
  (async () => {
    try {
      const allFindings: Finding[] = [];

      // Scan each global directory using the skill-audit scanner
      // We pass each parent dir as a "repo dir" — the scanner will look
      // for skill subdirectories within it
      for (const dir of existingDirs) {
        // The scanner looks for SKILL_DIR_PATTERNS relative to repoDir
        // For global dirs, we need to scan the parent (home)
        // so it finds ~/.claude/skills/, etc.
        const findings = await scanSkillAudit(dir);
        allFindings.push(...findings);
      }

      // Also scan from home dir directly (catches all patterns)
      if (existingDirs.length === 0) {
        // If no specific dirs found, still try from home
        const findings = await scanSkillAudit(home);
        allFindings.push(...findings);
      } else {
        // Run from home to catch patterns the individual scans might miss
        const homeFindings = await scanSkillAudit(home);
        // Deduplicate — only add findings not already present
        const existingMessages = new Set(allFindings.map((f) => `${f.file}|${f.message}`));
        for (const f of homeFindings) {
          const key = `${f.file}|${f.message}`;
          if (!existingMessages.has(key)) {
            allFindings.push(f);
          }
        }
      }

      // Carry forward dismissals from previous local skill scans
      const previousReport = await prisma.securityReport.findFirst({
        where: {
          repoName: "Local Skills",
          userId: userId,
          status: "completed",
          id: { not: report.id },
        },
        orderBy: { createdAt: "desc" },
        select: { id: true, findings: true },
      });

      let finalFindings = allFindings;
      if (previousReport?.findings) {
        const previousFindings: Finding[] = JSON.parse(previousReport.findings);
        const dismissed = previousFindings.filter((f) => f.status === "dismissed");
        if (dismissed.length > 0) {
          const dismissedKeys = new Map<string, Finding>();
          for (const f of dismissed) {
            dismissedKeys.set(`${f.testId}|${f.file ?? ""}|${f.message}`, f);
          }
          finalFindings = allFindings.map((f) => {
            const prev = dismissedKeys.get(`${f.testId}|${f.file ?? ""}|${f.message}`);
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
        }
      }

      // Calculate scores
      const counts: SeverityCounts = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
      for (const f of finalFindings) counts[f.severity]++;

      const score = calculateScore(counts);
      const grade = deriveGrade(score, counts);
      const { recommendation, reason } = deriveRecommendation(grade);
      const reviewed = calculateReviewedScore(finalFindings);

      const hasFail = finalFindings.some((f) => f.severity === "critical" || f.severity === "high");

      await prisma.securityReport.update({
        where: { id: report.id },
        data: {
          status: "completed",
          score,
          grade,
          recommendation,
          recommendationReason: reason,
          topConcern: finalFindings.find((f) => f.severity !== "info")?.message || null,
          severityCounts: JSON.stringify(counts),
          testsPassed: hasFail ? 0 : 1,
          testsFailed: hasFail ? 1 : 0,
          completedTests: 1,
          duration: Date.now() - startTime,
          findings: JSON.stringify(finalFindings),
          reviewedScore: reviewed?.reviewedScore ?? null,
          reviewedGrade: reviewed?.reviewedGrade ?? null,
        },
      });
    } catch (err) {
      await prisma.securityReport.update({
        where: { id: report.id },
        data: {
          status: "failed",
          duration: Date.now() - startTime,
          recommendationReason: err instanceof Error ? err.message : "Unknown error",
        },
      });
    }
  })();

  return NextResponse.json({ id: report.id }, { status: 201 });
}
