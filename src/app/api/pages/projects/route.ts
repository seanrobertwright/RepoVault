import { pageResponse } from "@/lib/pages/page-route";
import { loadProjectsPage } from "@/lib/pages/projects";

// GET /api/pages/projects: the props of the project list
export async function GET() {
  return pageResponse("/api/pages/projects", loadProjectsPage);
}
