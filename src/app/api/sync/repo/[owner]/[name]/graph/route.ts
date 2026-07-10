/**
 * GET /api/sync/repo/[owner]/[name]/graph
 *
 * Returns the ownership-scoped `GraphDataDTO` for the authenticated user's
 * owner/name repo, so the graph can render INLINE inside the slide-in repo
 * viewer (GitHubViewerPane) instead of on a standalone route. This is the same
 * data the RSC graph page loads — `loadGraphData` performs the userId-scoped
 * ownership gate (returns null → 404 here) and the 24-09 lazy layout backfill.
 *
 * Error contract:
 *   401 { error: "Unauthorized" }     — no session
 *   404 { error: "Repo not found" }   — user does not own the repo (loadGraphData null)
 *   500 { error: <message> }          — unexpected failure
 */
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { loadGraphData } from "@/app/(viewer)/[owner]/[repo]/graph/graph-data";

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
    const data = await loadGraphData(owner, name, session.user.id);
    if (!data) {
      return NextResponse.json({ error: "Repo not found" }, { status: 404 });
    }
    return NextResponse.json(data);
  } catch (err) {
    console.error("GET /api/sync/repo/graph error:", err);
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
