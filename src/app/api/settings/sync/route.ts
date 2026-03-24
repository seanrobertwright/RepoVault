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
    const update: { syncInterval?: number; lastSyncedAt?: Date; glowLevel?: string } = {};

    if (typeof body.syncInterval === "number") {
      update.syncInterval = body.syncInterval;
    }
    if (typeof body.lastSyncedAt === "string") {
      update.lastSyncedAt = new Date(body.lastSyncedAt);
    }
    if (typeof body.glowLevel === "string" && ["off", "light", "medium", "heavy"].includes(body.glowLevel)) {
      update.glowLevel = body.glowLevel;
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
      lastSyncedAt: settings.lastSyncedAt?.toISOString() ?? null,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to update" },
      { status: 400 }
    );
  }
}
