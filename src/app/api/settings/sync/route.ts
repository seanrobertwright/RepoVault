import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const settings = await prisma.userSettings.findUnique({
    where: { userId: session.user.id },
  });

  return NextResponse.json({
    syncInterval: settings?.syncInterval ?? 86400000,
    glowLevel: settings?.glowLevel ?? "medium",
    trendingRepoCount: settings?.trendingRepoCount ?? 10,
    recommendedRepoCount: settings?.recommendedRepoCount ?? 10,
    scoutMinRepos: settings?.scoutMinRepos ?? 5,
    securityStalenessDays: settings?.securityStalenessDays ?? 30,
    securityDefaultPreset: settings?.securityDefaultPreset ?? "full",
    forkStalenessThreshold: settings?.forkStalenessThreshold ?? 10,
    lastSyncedAt: settings?.lastSyncedAt?.toISOString() ?? null,
  });
}

export async function PUT(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const update: { syncInterval?: number; lastSyncedAt?: Date; glowLevel?: string; trendingRepoCount?: number; recommendedRepoCount?: number; scoutMinRepos?: number; securityStalenessDays?: number; securityDefaultPreset?: string; forkStalenessThreshold?: number } = {};

    if (typeof body.syncInterval === "number") {
      update.syncInterval = body.syncInterval;
    }
    if (typeof body.lastSyncedAt === "string") {
      update.lastSyncedAt = new Date(body.lastSyncedAt);
    }
    if (typeof body.glowLevel === "string" && ["off", "light", "medium", "heavy"].includes(body.glowLevel)) {
      update.glowLevel = body.glowLevel;
    }
    if (typeof body.trendingRepoCount === "number" && [5, 10, 15, 20, 100].includes(body.trendingRepoCount)) {
      update.trendingRepoCount = body.trendingRepoCount;
    }
    if (typeof body.recommendedRepoCount === "number" && [5, 10, 15, 20, 30].includes(body.recommendedRepoCount)) {
      update.recommendedRepoCount = body.recommendedRepoCount;
    }
    if (typeof body.scoutMinRepos === "number" && [3, 5, 10, 15, 20].includes(body.scoutMinRepos)) {
      update.scoutMinRepos = body.scoutMinRepos;
    }
    if (typeof body.securityStalenessDays === "number") {
      update.securityStalenessDays = body.securityStalenessDays;
    }
    if (typeof body.securityDefaultPreset === "string") {
      update.securityDefaultPreset = body.securityDefaultPreset;
    }
    if (typeof body.forkStalenessThreshold === "number" && [5, 10, 20, 50].includes(body.forkStalenessThreshold)) {
      update.forkStalenessThreshold = body.forkStalenessThreshold;
    }

    const settings = await prisma.userSettings.upsert({
      where: { userId: session.user.id },
      update,
      create: {
        userId: session.user.id,
        ...update,
      },
    });

    return NextResponse.json({
      syncInterval: settings.syncInterval,
      glowLevel: settings.glowLevel,
      trendingRepoCount: settings.trendingRepoCount,
      recommendedRepoCount: settings.recommendedRepoCount,
      scoutMinRepos: settings.scoutMinRepos,
      securityStalenessDays: settings.securityStalenessDays,
      securityDefaultPreset: settings.securityDefaultPreset,
      forkStalenessThreshold: settings.forkStalenessThreshold,
      lastSyncedAt: settings.lastSyncedAt?.toISOString() ?? null,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to update" },
      { status: 400 }
    );
  }
}
