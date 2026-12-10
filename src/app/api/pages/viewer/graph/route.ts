import type { NextRequest } from "next/server";
import { loadGraphData } from "@/app/(viewer)/[owner]/[repo]/graph/graph-data";
import { pageResponse, refuseMissing } from "@/lib/pages/page-route";

// GET /api/pages/viewer/graph?owner&repo: the props of a saved repo's commit graph
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  return pageResponse("/api/pages/viewer/graph", async (userId) => {
    const refusal = refuseMissing(params, ["owner", "repo"]);
    if (refusal) throw refusal;
    return loadGraphData(params.get("owner")!, params.get("repo")!, userId);
  });
}
