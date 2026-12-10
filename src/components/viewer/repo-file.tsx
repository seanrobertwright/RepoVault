import { Download } from "lucide-react";
import { BlobContent } from "@/components/viewer/blob-content";
import { Breadcrumbs } from "@/components/viewer/breadcrumbs";
import { FileHeader } from "@/components/viewer/file-header";
import { isImageFile } from "@/lib/file-utils";
import type { CodeAddress } from "@/lib/repo-code-address";
import { getLanguageFromPath } from "@/lib/shiki";

/** The props of a file's page, which `GET /api/pages/viewer/file` returns. */
export type RepoFilePageData =
  | { type: "directory" }
  | {
      type: "file";
      name: string;
      size: number;
      sha: string;
      /** The text of the file. Null when it is an image, empty or too large. */
      content: string | null;
      downloadUrl: string | null;
      htmlUrl: string | null;
    };

interface RepoFileProps extends Required<CodeAddress> {
  file: Extract<RepoFilePageData, { type: "file" }>;
  /** `file.content` as colored HTML, from `highlightCode`. */
  highlightedHtml: string;
}

export function RepoFile({ owner, repo, branch, path, file, highlightedHtml }: RepoFileProps) {
  const breadcrumbs = <Breadcrumbs owner={owner} repo={repo} branch={branch} path={path} />;

  if (isImageFile(path)) {
    return (
      <div className="space-y-4">
        {breadcrumbs}
        <FileHeader
          path={path}
          size={file.size}
          lineCount={0}
          language="image"
          downloadUrl={file.downloadUrl}
          htmlUrl={file.htmlUrl}
          owner={owner}
          repo={repo}
        />
        <div className="border border-[var(--border-color)] rounded-lg p-8 flex items-center justify-center bg-[var(--background-card)]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={file.downloadUrl ?? undefined}
            alt={file.name}
            className="max-w-full max-h-[600px] object-contain"
          />
        </div>
      </div>
    );
  }

  if (file.content === null) {
    return (
      <div className="space-y-4">
        {breadcrumbs}
        <div className="border border-[var(--border-color)] rounded-lg p-8 text-center bg-[var(--background-card)]">
          <p className="text-foreground-muted mb-4">
            Binary file ({(file.size / 1024).toFixed(1)} KB)
          </p>
          {file.downloadUrl && (
            <a
              href={file.downloadUrl}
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

  return (
    <div className="space-y-0">
      {breadcrumbs}
      <div className="mt-4">
        <BlobContent
          // The editor starts from the file's text, so another file or version starts afresh.
          key={`${owner}/${repo}/${branch}/${path}@${file.sha}`}
          owner={owner}
          repo={repo}
          branch={branch}
          filePath={path}
          fileName={file.name}
          content={file.content}
          sha={file.sha}
          highlightedHtml={highlightedHtml}
          lineCount={file.content.split("\n").length}
          size={file.size}
          language={getLanguageFromPath(path)}
          downloadUrl={file.downloadUrl}
          htmlUrl={file.htmlUrl}
        />
      </div>
    </div>
  );
}
