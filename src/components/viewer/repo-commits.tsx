import { GitCommit, User } from "lucide-react";
import { timeAgo } from "@/lib/format";

/** The props of a repo's commit list, which `GET /api/pages/viewer/commits` returns. */
export interface RepoCommitsPageData {
  commits: {
    sha: string;
    subject: string;
    authorName: string | null;
    authorAvatarUrl: string | null;
    date: string | null;
    url: string;
  }[];
}

/** `path` is the file whose commits these are, if they are not the whole repo's. */
export function RepoCommits({ commits, path }: RepoCommitsPageData & { path?: string }) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-foreground flex items-center gap-2">
          <GitCommit className="w-5 h-5 text-neon-cyan" />
          Commits
          {path && (
            <span className="text-sm font-normal text-foreground-muted font-mono">
              {path}
            </span>
          )}
        </h1>
        <span className="text-sm text-foreground-muted">
          {commits.length} commit{commits.length !== 1 ? "s" : ""}
        </span>
      </div>

      <div className="space-y-2">
        {commits.map((commit) => (
          <div
            key={commit.sha}
            className="border border-[var(--border-color)] rounded-lg p-4 bg-[var(--background-card)] hover:border-[var(--border-hover)] transition-colors"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-foreground truncate">
                  {commit.subject}
                </p>
                <div className="flex items-center gap-2 mt-2">
                  {commit.authorAvatarUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={commit.authorAvatarUrl}
                      alt={commit.authorName || "Author"}
                      className="w-5 h-5 rounded-full"
                    />
                  ) : (
                    <User className="w-5 h-5 text-foreground-muted" />
                  )}
                  <span className="text-xs text-foreground-muted">
                    {commit.authorName || "Unknown"}
                  </span>
                  {commit.date && (
                    <span className="text-xs text-foreground-muted">
                      {timeAgo(commit.date)}
                    </span>
                  )}
                </div>
              </div>
              <a
                href={commit.url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono text-xs px-2 py-1 rounded bg-[var(--background-secondary)] border border-[var(--border-color)] text-neon-cyan hover:text-neon-pink hover:border-neon-pink transition-colors flex-shrink-0"
              >
                {commit.sha.slice(0, 7)}
              </a>
            </div>
          </div>
        ))}
      </div>

      {commits.length === 0 && (
        <div className="text-center py-16 text-foreground-muted">
          No commits found
        </div>
      )}
    </div>
  );
}
