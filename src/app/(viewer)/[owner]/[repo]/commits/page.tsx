import { auth, SessionWithToken } from "@/lib/auth";
import { createGitHubClient } from "@/lib/github-client";
import { redirect } from "next/navigation";
import { GitCommit, User } from "lucide-react";

function timeAgo(dateStr: string): string {
  const now = new Date();
  const date = new Date(dateStr);
  const seconds = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(months / 12)}y ago`;
}

export default async function CommitsPage({
  params,
  searchParams,
}: {
  params: Promise<{ owner: string; repo: string }>;
  searchParams: Promise<{ path?: string }>;
}) {
  const { owner, repo } = await params;
  const { path: filePath } = await searchParams;

  const session = (await auth()) as SessionWithToken | null;
  if (!session?.accessToken) {
    redirect("/login");
  }

  const octokit = createGitHubClient(session.accessToken);

  let commits;
  try {
    const { data } = await octokit.rest.repos.listCommits({
      owner,
      repo,
      ...(filePath ? { path: filePath } : {}),
      per_page: 30,
    });
    commits = data;
  } catch {
    return (
      <div className="text-center py-16">
        <h2 className="text-lg font-semibold text-neon-pink text-glow-pink mb-1">
          Failed to load commits
        </h2>
        <p className="text-foreground-muted text-sm">
          Could not fetch commit history for {owner}/{repo}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-foreground flex items-center gap-2">
          <GitCommit className="w-5 h-5 text-neon-cyan" />
          Commits
          {filePath && (
            <span className="text-sm font-normal text-foreground-muted font-mono">
              {filePath}
            </span>
          )}
        </h1>
        <span className="text-sm text-foreground-muted">
          {commits.length} commit{commits.length !== 1 ? "s" : ""}
        </span>
      </div>

      <div className="space-y-2">
        {commits.map((commit) => {
          const message = commit.commit.message.split("\n")[0];
          const author = commit.commit.author;
          const sha = commit.sha.slice(0, 7);

          return (
            <div
              key={commit.sha}
              className="border border-[var(--border-color)] rounded-lg p-4 bg-[var(--background-card)] hover:border-[var(--border-hover)] transition-colors"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground truncate">
                    {message}
                  </p>
                  <div className="flex items-center gap-2 mt-2">
                    {commit.author?.avatar_url ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={commit.author.avatar_url}
                        alt={author?.name || "Author"}
                        className="w-5 h-5 rounded-full"
                      />
                    ) : (
                      <User className="w-5 h-5 text-foreground-muted" />
                    )}
                    <span className="text-xs text-foreground-muted">
                      {author?.name || "Unknown"}
                    </span>
                    {author?.date && (
                      <span className="text-xs text-foreground-muted">
                        {timeAgo(author.date)}
                      </span>
                    )}
                  </div>
                </div>
                <a
                  href={commit.html_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono text-xs px-2 py-1 rounded bg-[var(--background-secondary)] border border-[var(--border-color)] text-neon-cyan hover:text-neon-pink hover:border-neon-pink transition-colors flex-shrink-0"
                >
                  {sha}
                </a>
              </div>
            </div>
          );
        })}
      </div>

      {commits.length === 0 && (
        <div className="text-center py-16 text-foreground-muted">
          No commits found
        </div>
      )}
    </div>
  );
}
