import { pageResponse } from "@/lib/pages/page-route";
import { loadReposPage } from "@/lib/pages/repos";

// GET /api/pages/repos: the props of the page with every saved repo
export async function GET() {
  return pageResponse("/api/pages/repos", loadReposPage);
}
