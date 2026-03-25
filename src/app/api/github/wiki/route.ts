import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  const page = req.nextUrl.searchParams.get("page");

  if (!owner || !repo) {
    return NextResponse.json({ error: "owner and repo required" }, { status: 400 });
  }

  const wikiRepo = `${repo}.wiki`;

  if (page) {
    // Fetch specific page content
    try {
      const { data } = await octokit.rest.repos.getContent({
        owner,
        repo: wikiRepo,
        path: `${page}.md`,
      });

      if ("content" in data && data.content) {
        const content = Buffer.from(data.content, "base64").toString("utf-8");
        return NextResponse.json({ content, name: page });
      }

      return NextResponse.json({ error: "Not a file" }, { status: 404 });
    } catch (err: unknown) {
      // Try without .md extension (some wiki pages use other formats)
      try {
        const { data } = await octokit.rest.repos.getContent({
          owner,
          repo: wikiRepo,
          path: page,
        });

        if ("content" in data && data.content) {
          const content = Buffer.from(data.content, "base64").toString("utf-8");
          return NextResponse.json({ content, name: page });
        }
      } catch {
        // Fall through to 404
      }

      return NextResponse.json({ error: "Page not found" }, { status: 404 });
    }
  }

  // List all wiki pages - try master first, then main
  for (const branch of ["master", "main"]) {
    try {
      const { data } = await octokit.rest.git.getTree({
        owner,
        repo: wikiRepo,
        tree_sha: branch,
        recursive: "true",
      });

      const pages = data.tree
        .filter((item) => item.path?.endsWith(".md") && item.type === "blob")
        .map((item) => {
          const name = item.path!.replace(/\.md$/, "");
          return { name, path: item.path! };
        });

      return NextResponse.json({ pages, hasWiki: true });
    } catch {
      // Try next branch
      continue;
    }
  }

  // No wiki found
  return NextResponse.json({ pages: [], hasWiki: false });
});
