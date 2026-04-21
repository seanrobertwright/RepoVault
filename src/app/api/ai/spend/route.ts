/**
 * GET /api/ai/spend
 *
 * Returns the authenticated user's rolling-24h AI spend, daily cap, and rollover
 * time. Consumed by the sidebar AISpendIndicator and the Settings AIFeaturesCard
 * progress bar. Single source of truth for "how much have I spent on AI today?".
 *
 * Response shape:
 *   { spendCents: number, capCents: number, resumesAt: string }
 *
 * spendCents = Math.round(SUM(AIUsage.costEstimate WHERE createdAt >= now-24h) * 100)
 * capCents   = UserSettings.aiDailyCapCents (default 500)
 * resumesAt  = ISO timestamp of now + 24h
 */
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const [agg, settings] = await Promise.all([
    prisma.aIUsage.aggregate({
      where: { createdAt: { gte: since } },
      _sum: { costEstimate: true },
    }),
    prisma.userSettings.findUnique({ where: { userId } }),
  ]);

  const spendCents = Math.round((agg._sum.costEstimate ?? 0) * 100);
  const capCents = settings?.aiDailyCapCents ?? 500;
  const resumesAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  return NextResponse.json({ spendCents, capCents, resumesAt });
}
