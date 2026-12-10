import { pageResponse } from "@/lib/pages/page-route";
import { loadProjectDetailPage } from "@/lib/pages/projects";

// GET /api/pages/projects/[id]: the props of a project's page
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return pageResponse("/api/pages/projects/[id]", (userId) => loadProjectDetailPage(userId, id));
}
