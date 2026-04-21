import { prisma } from "@/lib/prisma";

const COST_PER_1K: Record<string, { input: number; output: number }> = {
  "claude-sonnet-4-20250514": { input: 0.003, output: 0.015 },
  "claude-haiku-4-20250506": { input: 0.0008, output: 0.004 },
  "claude-haiku-4-5-20251001": { input: 0.001, output: 0.005 },
  "gpt-4o": { input: 0.0025, output: 0.01 },
  "gpt-4o-mini": { input: 0.00015, output: 0.0006 },
  default: { input: 0.001, output: 0.002 },
};

function estimateCost(
  model: string,
  inputTokens: number,
  outputTokens: number
): number {
  const rates = COST_PER_1K[model] ?? COST_PER_1K.default;
  return (
    (inputTokens / 1000) * rates.input +
    (outputTokens / 1000) * rates.output
  );
}

export async function logUsage(params: {
  feature: string;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
}): Promise<void> {
  await prisma.aIUsage.create({
    data: {
      feature: params.feature,
      provider: params.provider,
      model: params.model,
      inputTokens: params.inputTokens,
      outputTokens: params.outputTokens,
      costEstimate: estimateCost(
        params.model,
        params.inputTokens,
        params.outputTokens
      ),
    },
  });
}

export async function getUsageStats(params?: {
  startDate?: Date;
  endDate?: Date;
}) {
  const where: Record<string, unknown> = {};
  if (params?.startDate || params?.endDate) {
    where.createdAt = {
      ...(params.startDate ? { gte: params.startDate } : {}),
      ...(params.endDate ? { lte: params.endDate } : {}),
    };
  }

  const [records, totals] = await Promise.all([
    prisma.aIUsage.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    prisma.aIUsage.aggregate({
      where,
      _sum: {
        inputTokens: true,
        outputTokens: true,
        costEstimate: true,
      },
      _count: true,
    }),
  ]);

  return {
    records,
    totals: {
      inputTokens: totals._sum.inputTokens ?? 0,
      outputTokens: totals._sum.outputTokens ?? 0,
      totalCost: totals._sum.costEstimate ?? 0,
      requestCount: totals._count,
    },
  };
}

export const __test__ = { estimateCost };
