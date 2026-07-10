import { auth, SessionWithToken } from "@/lib/auth";
import { redirect, notFound } from "next/navigation";
import { loadGraphData } from "./graph-data";
import GraphClient from "./graph-client";

/**
 * Auth-guarded RSC route for the GitGowen commit graph (GRAPH-01).
 *
 * Mirrors `commits/page.tsx`: authenticate FIRST (T-24-02), then hand
 * ownership-scoped layout data (T-24-01) to the `dynamic({ ssr: false })`
 * client island. Pixi is NEVER imported here — the boundary lives in
 * `graph-client.tsx`.
 */
export default async function GraphPage({
  params,
}: {
  params: Promise<{ owner: string; repo: string }>;
}) {
  const { owner, repo } = await params;

  const session = (await auth()) as SessionWithToken | null;
  if (!session?.user?.id) {
    redirect("/login");
  }

  // Ownership-scoped read. A crafted / non-owned / missing owner/name returns
  // null → not-found, never another user's graph (no fall-through data read).
  const data = await loadGraphData(owner, repo, session.user.id);
  if (!data) {
    notFound();
  }

  return <GraphClient data={data} owner={owner} repo={repo} />;
}
