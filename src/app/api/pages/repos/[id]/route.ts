import { pageResponse } from "@/lib/pages/page-route";
import { loadRepoDetailPage } from "@/lib/pages/repos";

// GET /api/pages/repos/[id]: the props of a saved repo's page
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return pageResponse("/api/pages/repos/[id]", (userId) => loadRepoDetailPage(userId, id));
}
