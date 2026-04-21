/**
 * Daily-cap accounting (Research §Pricing Calibration).
 *
 * Rolling-24h spend is SUM(AIUsage.costEstimate) in the last 24h, scaled to
 * cents. Backed by the AIUsage(createdAt) index added in Plan 17-01.
 *
 * Batch-cost projection uses the conservative per-batch ceiling:
 *   labels-only: 2¢/batch, explanation: 4¢/batch
 * Orchestrator must call checkCap BEFORE dequeueing each batch; when
 * blocked=true, runClassifier returns {paused:true} so the queue drains.
 */
import { prisma } from "@/lib/prisma";

export async function getRolling24hSpendCents(): Promise<number> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const agg = await prisma.aIUsage.aggregate({
    where: { createdAt: { gte: since } },
    _sum: { costEstimate: true },
  });
  return Math.round((agg._sum.costEstimate ?? 0) * 100);
}

export function projectBatchCostCents(
  batchSize: number,
  includeExplanation: boolean
): number {
  const perBatch = includeExplanation ? 4 : 2;
  return Math.ceil(batchSize / 20) * perBatch;
}

export interface CapCheck {
  blocked: boolean;
  spendCents: number;
  capCents: number;
  resumesAt: Date;
}

export async function checkCap(
  capCents: number,
  includeExplanation: boolean
): Promise<CapCheck> {
  const spendCents = await getRolling24hSpendCents();
  const projected = projectBatchCostCents(20, includeExplanation);
  const resumesAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  return {
    blocked: spendCents + projected >= capCents,
    spendCents,
    capCents,
    resumesAt,
  };
}
