/**
 * POST /api/classify/repo/[owner]/[name]
 *
 * Manual "Re-classify commits" trigger for a repo owned by the authenticated
 * user. Schedules `runClassifier` via queueMicrotask and returns 202 immediately
 * — does NOT await the classifier (mirrors Phase 16-04 sync route pattern).
 *
 * Error contract (matches /api/sync/repo/[owner]/[name]):
 *   401 { error: "Unauthorized" }           — no session
 *   404 { error: "Repo not found: o/n" }    — user does not own the repo
 *                                              (deliberately 404, not 403, to
 *                                               avoid leaking repo existence)
 */
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { runClassifierDeferred } from "./classifier-import";

export const dynamic = "force-dynamic";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ owner: string; name: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;
  const { owner, name } = await params;
  const fullName = `${owner}/${name}`;

  const repo = await prisma.repo.findFirst({
    where: { fullName, userId },
    select: { id: true },
  });
  if (!repo) {
    return NextResponse.json(
      { error: `Repo not found: ${fullName}` },
      { status: 404 }
    );
  }

  // Fire-and-forget — do NOT await. Classifier module is implemented by Plan
  // 17-02; `runClassifierDeferred` wraps a dynamic import so this route
  // compiles and tests cleanly even when 17-02 hasn't landed yet.
  queueMicrotask(() => {
    runClassifierDeferred({ repoId: repo.id, userId }).catch((err) =>
      console.error("manual classifier trigger failed:", err)
    );
  });

  return NextResponse.json(
    { accepted: true, repoId: repo.id },
    { status: 202 }
  );
}
