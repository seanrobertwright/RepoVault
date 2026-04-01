import { prisma } from "@/lib/prisma";

const ORPHAN_THRESHOLD_MS = 30 * 60 * 1000; // 30 minutes

let lastRecoveryCheck = 0;
const RECOVERY_DEBOUNCE_MS = 5 * 60 * 1000; // Only check every 5 minutes

export async function recoverOrphanedReports(): Promise<number> {
  const now = Date.now();
  if (now - lastRecoveryCheck < RECOVERY_DEBOUNCE_MS) return 0;
  lastRecoveryCheck = now;

  const cutoff = new Date(now - ORPHAN_THRESHOLD_MS);
  const result = await prisma.securityReport.updateMany({
    where: {
      status: { in: ["pending", "running"] },
      updatedAt: { lt: cutoff },
    },
    data: {
      status: "failed",
      recommendationReason: "Report was orphaned — server may have restarted during scan. Please re-run.",
    },
  });
  return result.count;
}
