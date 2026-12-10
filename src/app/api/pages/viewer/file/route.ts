import { loadRepoFile, viewerPageRoute } from "@/lib/pages/viewer";

// GET /api/pages/viewer/file?owner&repo&branch&path: the props of a file's page
export const GET = viewerPageRoute(
  (octokit, address, params) =>
    loadRepoFile(octokit, address, params.get("branch")!, params.get("path") ?? ""),
  ["branch"],
);
