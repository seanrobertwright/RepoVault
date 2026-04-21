/**
 * GET /api/sync/repo/[owner]/[name]/status
 *
 * Returns the latest SyncJob status for the authenticated user's
 * owner/name repo. The response shape is the SyncStatus contract from
 * `src/lib/graph/types.ts` and is consumed verbatim by Phase 19's
 * graph-panel header (CONTEXT.md §Progress reporting):
 *
 *   { status, progress, total, lastError }
 *
 * Synthetic "idle" status is returned when no SyncJob row exists for
 * the repo yet — distinguishes "never synced" from "syncing but zero
 * progress".
 *
 * Error contract:
 *   401 { error: "Unauthorized" }     — no session
 *   404 { error: "Repo not found" }   — user does not own the repo
 *   500 { error: <message> }          — unexpected failure
 */
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ owner: string; name: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { owner, name } = await params;
    const fullName = `${owner}/${name}`;
    const repo = await prisma.repo.findFirst({
      where: { fullName, userId: session.user.id },
      select: { id: true },
    });
    if (!repo) {
      return NextResponse.json({ error: "Repo not found" }, { status: 404 });
    }

    const job = await prisma.syncJob.findFirst({
      where: { repoId: repo.id },
      orderBy: { startedAt: "desc" },
      select: {
        status: true,
        progress: true,
        total: true,
        lastError: true,
      },
    });

    if (!job) {
      // Synthetic "idle" — distinguishes "never synced" from zero-progress.
      return NextResponse.json({
        status: "idle",
        progress: 0,
        total: null,
        lastError: null,
      });
    }

    return NextResponse.json({
      status: job.status,
      progress: job.progress,
      total: job.total,
      lastError: job.lastError,
    });
  } catch (err) {
    console.error("GET /api/sync/repo/status error:", err);
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
