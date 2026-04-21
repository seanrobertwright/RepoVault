/**
 * POST /api/sync/repo/[owner]/[name]
 *
 * Triggers a full sync for the owner/name repo owned by the authenticated
 * user. Returns `202 Accepted` with `{jobId}` before the sync worker
 * touches GitHub — the handler schedules `runSync` via `queueMicrotask`
 * inside `enqueueSync` (SYNC-01).
 *
 * Error contract:
 *   401 { error: "Unauthorized" }               — no session
 *   400 { error: "Invalid repo path" }          — missing owner/name
 *   404 { error: "Repo not found: o/n" }        — user does not own the repo
 *   409 { error: "Sync already in flight", existingJobId }
 *                                               — SyncAlreadyInFlightError bubbled
 *                                                 up from acquireSyncLock
 *   500 { error: <message> }                    — unexpected failure
 *
 * Manual POST is NEVER gated by `shouldAutoSync` — Phase 19 auto-triggers
 * use that helper; manual triggers always run.
 */
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { enqueueSync } from "@/lib/graph/sync";
import { SyncAlreadyInFlightError } from "@/lib/graph/types";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ owner: string; name: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { owner, name } = await params;
    if (!owner || !name) {
      return NextResponse.json(
        { error: "Invalid repo path" },
        { status: 400 }
      );
    }

    const { jobId } = await enqueueSync({
      userId: session.user.id,
      owner,
      name,
      kind: "full",
    });
    return NextResponse.json({ jobId }, { status: 202 });
  } catch (err) {
    if (err instanceof SyncAlreadyInFlightError) {
      return NextResponse.json(
        {
          error: "Sync already in flight",
          existingJobId: err.existingJobId,
        },
        { status: 409 }
      );
    }
    const message = err instanceof Error ? err.message : String(err);
    const status = message.startsWith("Repo not found") ? 404 : 500;
    console.error("POST /api/sync/repo error:", err);
    return NextResponse.json({ error: message }, { status });
  }
}
