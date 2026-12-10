import { NextRequest, NextResponse } from "next/server";
import { auth, getGitHubAccessToken } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createGitHubClient } from "@/lib/github-client";
import { runScanOrchestrator } from "@/lib/security/orchestrator";
import { recoverOrphanedReports } from "@/lib/security/recover-orphans";
import { logger } from "@/lib/logger";

const MAX_CONCURRENT_REPORTS = 2;

export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await recoverOrphanedReports();

  const searchParams = request.nextUrl.searchParams;
  const search = searchParams.get("search") || "";
  const status = searchParams.get("status") || "";
  const age = searchParams.get("age") || "";
  const sort = searchParams.get("sort") || "worst";

  const where: Record<string, unknown> = { userId: session.user.id };
  if (search) where.repoName = { contains: search };
  if (status === "in_progress") {
    where.status = { in: ["pending", "running"] };
  } else if (status === "failed") {
    where.status = "failed";
  } else if (["critical", "warning", "healthy"].includes(status)) {
    where.grade = status;
    where.status = "completed";
  }

  // Age filter: requires fetching user's staleness setting
  if (age === "stale" || age === "fresh") {
    const settings = await prisma.userSettings.findUnique({ where: { userId: session.user.id } });
    const stalenessDays = settings?.securityStalenessDays ?? 30;
    const cutoff = new Date(Date.now() - stalenessDays * 24 * 60 * 60 * 1000);
    if (age === "stale") {
      where.createdAt = { lt: cutoff };
    } else {
      where.createdAt = { gte: cutoff };
    }
  }

  const orderBy: Record<string, string> = {};
  switch (sort) {
    case "worst": orderBy.score = "asc"; break;
    case "best": orderBy.score = "desc"; break;
    case "newest": orderBy.createdAt = "desc"; break;
    case "oldest": orderBy.createdAt = "asc"; break;
    default: orderBy.score = "asc";
  }

  const reports = await prisma.securityReport.findMany({
    where,
    orderBy,
    select: {
      id: true, repoName: true, repoUrl: true, isExternal: true,
      preset: true, selectedTests: true, status: true, completedTests: true, totalTests: true,
      score: true, grade: true, recommendation: true, topConcern: true,
      severityCounts: true, testsPassed: true, testsFailed: true,
      reviewedScore: true, reviewedGrade: true, reviewedAt: true,
      createdAt: true,
    },
  });

  return NextResponse.json(reports);
}

export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Check concurrency limit
  const runningCount = await prisma.securityReport.count({
    where: {
      userId: session.user.id,
      status: { in: ["pending", "running"] },
    },
  });
  if (runningCount >= MAX_CONCURRENT_REPORTS) {
    return NextResponse.json(
      { error: "Maximum concurrent reports reached. Wait for current scans to finish." },
      { status: 429 }
    );
  }

  const body = await request.json();
  const { repoName, repoUrl, isExternal, preset, selectedTests } = body;

  if (!repoName || !repoUrl || !selectedTests?.length) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }

  // Read the token before the report exists, so an error here can't leave a
  // pending report that counts towards the limit. Without a token the scan still
  // runs, and the orchestrator marks the GitHub checks as failed.
  const githubToken = await getGitHubAccessToken(session.user.id);
  const octokit = githubToken ? createGitHubClient(githubToken) : undefined;

  const report = await prisma.securityReport.create({
    data: {
      userId: session.user.id,
      repoName,
      repoUrl,
      isExternal: isExternal || false,
      preset: preset || "custom",
      selectedTests: JSON.stringify(selectedTests),
      totalTests: selectedTests.length,
    },
  });

  // Fire-and-forget: start scan asynchronously
  runScanOrchestrator({
    reportId: report.id,
    repoUrl,
    repoName,
    isExternal: isExternal || false,
    selectedTests,
    userId: session.user.id,
    octokit,
  }).catch((err) => {
    logger.error("orchestrator_unhandled", {
      reportId: report.id,
      error: err instanceof Error ? err.message : String(err),
    });
  });

  return NextResponse.json({ id: report.id }, { status: 201 });
}
