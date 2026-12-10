import type { NextRequest } from "next/server";
import { loadGraphData } from "@/app/(viewer)/[owner]/[repo]/graph/graph-data";
import { pageResponse } from "@/lib/pages/page-route";

// GET /api/pages/viewer/graph?owner&repo: the props of a saved repo's commit graph
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  return pageResponse("/api/pages/viewer/graph", (userId) =>
    loadGraphData(searchParams.get("owner") ?? "", searchParams.get("repo") ?? "", userId),
  );
}
