/**
 * Startup recovery sweep — Pitfall 7.
 *
 * The sync worker fires `runSync` via `queueMicrotask` inside the Next.js
 * server process. If the process exits mid-sync (SIGTERM, SIGKILL, crash,
 * `pm2 restart`, etc.) any in-flight `SyncJob` row is abandoned in `running`
 * status with no one left to mark it failed. On the next Node runtime boot
 * this function sweeps all `queued` + `running` rows to `failed` with
 * `lastError: "server restart"`, letting the UI render a Retry button.
 *
 * This is called from `instrumentation.ts` (repo root) inside `register()`
 * when `NEXT_RUNTIME === "nodejs"`.
 */
import { prisma } from "@/lib/prisma";

export async function recoverOrphanedJobs(): Promise<number> {
  const result = await prisma.syncJob.updateMany({
    where: { status: { in: ["queued", "running"] } },
    data: {
      status: "failed",
      lastError: "server restart",
      completedAt: new Date(),
    },
  });
  if (result.count > 0) {
    console.log(
      `sync.recovery: marked ${result.count} orphaned job(s) as failed on boot`
    );
  }
  return result.count;
}
