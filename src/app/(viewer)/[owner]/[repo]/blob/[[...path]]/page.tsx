import { auth, getGitHubAccessToken, SessionWithToken } from "@/lib/auth";
import { createGitHubClient } from "@/lib/github-client";
import { getHighlighter, getLanguageFromPath, SHIKI_THEME, SHIKI_COLOR_REPLACEMENTS } from "@/lib/shiki";
import { Breadcrumbs } from "@/components/viewer/breadcrumbs";
import { FileHeader } from "@/components/viewer/file-header";
import { BlobContent } from "@/components/viewer/blob-content";
import { redirect } from "next/navigation";
import { Download } from "lucide-react";

const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "gif", "svg", "webp", "ico"]);

function isImageFile(path: string): boolean {
  const ext = path.split(".").pop()?.toLowerCase() || "";
  return IMAGE_EXTENSIONS.has(ext);
}

export default async function BlobPage({
  params,
}: {
  params: Promise<{ owner: string; repo: string; path?: string[] }>;
}) {
  const { owner, repo, path: pathSegments } = await params;

  const branch = pathSegments?.[0] || "main";
  const filePath = pathSegments?.slice(1) || [];
  const filePathStr = filePath.join("/");

  const session = (await auth()) as SessionWithToken | null;
  if (!session?.user?.id) {
    redirect("/login");
  }
  const accessToken = await getGitHubAccessToken(session.user.id);
  if (!accessToken) {
    redirect("/login");
  }

  const octokit = createGitHubClient(accessToken);

  let fileData: {
    content?: string;
    encoding?: string;
    size: number;
    sha: string;
    download_url: string | null;
    html_url: string;
    name: string;
  };

  try {
    const { data } = await octokit.rest.repos.getContent({
      owner,
      repo,
      path: filePathStr,
      ref: branch,
    });

    if (Array.isArray(data)) {
      // This is a directory, redirect to tree view
      redirect(`/${owner}/${repo}/tree/${branch}/${filePathStr}`);
    }

    fileData = data as typeof fileData;
  } catch {
    return (
      <div className="space-y-4">
        <Breadcrumbs owner={owner} repo={repo} branch={branch} path={filePath} type="blob" />
        <div className="text-center py-16">
          <h2 className="text-lg font-semibold text-neon-pink text-glow-pink mb-1">
            File Not Found
          </h2>
          <p className="text-foreground-muted text-sm">
            Could not find {filePathStr} on branch {branch}
          </p>
        </div>
      </div>
    );
  }

  // Image files
  if (isImageFile(filePathStr)) {
    return (
      <div className="space-y-4">
        <Breadcrumbs owner={owner} repo={repo} branch={branch} path={filePath} type="blob" />
        <FileHeader
          path={filePathStr}
          size={fileData.size}
          lineCount={0}
          language="image"
          downloadUrl={fileData.download_url}
          htmlUrl={fileData.html_url}
          owner={owner}
          repo={repo}
          branch={branch}
        />
        <div className="border border-[var(--border-color)] rounded-lg p-8 flex items-center justify-center bg-[var(--background-card)]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={fileData.download_url || ""}
            alt={fileData.name}
            className="max-w-full max-h-[600px] object-contain"
          />
        </div>
      </div>
    );
  }

  // Binary files (no content)
  if (!fileData.content) {
    return (
      <div className="space-y-4">
        <Breadcrumbs owner={owner} repo={repo} branch={branch} path={filePath} type="blob" />
        <div className="border border-[var(--border-color)] rounded-lg p-8 text-center bg-[var(--background-card)]">
          <p className="text-foreground-muted mb-4">
            Binary file ({(fileData.size / 1024).toFixed(1)} KB)
          </p>
          {fileData.download_url && (
            <a
              href={fileData.download_url}
              download
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-neon-cyan/10 border border-neon-cyan/30 text-neon-cyan hover:bg-neon-cyan/20 transition-colors"
            >
              <Download className="w-4 h-4" />
              Download
            </a>
          )}
        </div>
      </div>
    );
  }

  // Text files - decode and highlight
  const decoded = Buffer.from(fileData.content, "base64").toString("utf-8");
  const lines = decoded.split("\n");
  const lineCount = lines.length;
  const language = getLanguageFromPath(filePathStr);

  let html: string;
  try {
    const highlighter = await getHighlighter();
    html = highlighter.codeToHtml(decoded, {
      lang: language,
      theme: SHIKI_THEME,
      colorReplacements: SHIKI_COLOR_REPLACEMENTS,
    });
  } catch {
    // Fallback to plaintext if language not supported
    try {
      const highlighter = await getHighlighter();
      html = highlighter.codeToHtml(decoded, {
        lang: "plaintext",
        theme: SHIKI_THEME,
        colorReplacements: SHIKI_COLOR_REPLACEMENTS,
      });
    } catch {
      // Ultimate fallback
      html = `<pre><code>${decoded.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</code></pre>`;
    }
  }

  return (
    <div className="space-y-0">
      <Breadcrumbs owner={owner} repo={repo} branch={branch} path={filePath} type="blob" />
      <div className="mt-4">
        <BlobContent
          owner={owner}
          repo={repo}
          branch={branch}
          filePath={filePathStr}
          fileName={fileData.name}
          content={decoded}
          sha={fileData.sha}
          highlightedHtml={html}
          lineCount={lineCount}
          size={fileData.size}
          language={language}
          downloadUrl={fileData.download_url}
          htmlUrl={fileData.html_url}
        />
      </div>
    </div>
  );
}
