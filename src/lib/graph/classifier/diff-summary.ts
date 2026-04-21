/**
 * Diff-summary fetcher — GET /repos/{owner}/{name}/commits/{sha} via the
 * shared p-queue (SYNC-11 invariant) and user's GitHub token.
 *
 * Truncation rule (CONTEXT.md §"Diff representation"):
 *   - files.length > 500 OR sum(additions+deletions) > 10000
 *     → sort desc by total line delta, keep top 50, emit truncatedFiles meta.
 *   - Below threshold: truncatedFiles=null, full file list.
 */
import { queueFetch } from "@/lib/graph/sync/queue";
import { withGitHubToken } from "@/lib/graph/sync/token";
import type { DiffFile, DiffSummary } from "./types";

const FILE_COUNT_THRESHOLD = 500;
const LINE_COUNT_THRESHOLD = 10_000;
const KEEP_AFTER_TRUNCATE = 50;

interface GithubCommitFile {
  filename: string;
  additions?: number;
  deletions?: number;
  status?: string;
}

export async function fetchDiffSummary(
  sha: string,
  repo: { owner: string; name: string },
  userId: string
): Promise<DiffSummary> {
  const url = `https://api.github.com/repos/${repo.owner}/${repo.name}/commits/${sha}`;
  const payload = await withGitHubToken(userId, (token) =>
    queueFetch(url, token, userId)
  );
  const json = (payload.data ?? {}) as { files?: GithubCommitFile[] };
  const rawFiles: DiffFile[] = (json.files ?? []).map((f) => ({
    filename: f.filename,
    additions: f.additions ?? 0,
    deletions: f.deletions ?? 0,
    status: f.status ?? "modified",
  }));
  const totalLines = rawFiles.reduce(
    (acc, f) => acc + f.additions + f.deletions,
    0
  );
  if (
    rawFiles.length > FILE_COUNT_THRESHOLD ||
    totalLines > LINE_COUNT_THRESHOLD
  ) {
    const sorted = [...rawFiles].sort(
      (a, b) => b.additions + b.deletions - (a.additions + a.deletions)
    );
    const kept = sorted.slice(0, KEEP_AFTER_TRUNCATE);
    const keptLines = kept.reduce(
      (acc, f) => acc + f.additions + f.deletions,
      0
    );
    return {
      files: kept,
      truncatedFiles: {
        count: rawFiles.length,
        linesOmitted: totalLines - keptLines,
      },
    };
  }
  return { files: rawFiles, truncatedFiles: null };
}
