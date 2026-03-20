import Link from "next/link";
import { auth, SessionWithToken } from "@/lib/auth";
import { createGitHubClient } from "@/lib/github-client";
import {
  Star,
  GitFork,
  Eye,
  Code,
  CircleDot,
  GitPullRequest,
  Play,
  ExternalLink,
} from "lucide-react";
import { redirect } from "next/navigation";

function formatCount(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

export default async function RepoLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ owner: string; repo: string }>;
}) {
  const { owner, repo } = await params;

  const session = (await auth()) as SessionWithToken | null;
  if (!session?.accessToken) {
    redirect("/login");
  }

  const octokit = createGitHubClient(session.accessToken);

  let repoData;
  try {
    const { data } = await octokit.rest.repos.get({ owner, repo });
    repoData = data;
  } catch {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-neon-pink text-glow-pink mb-2">
            Repository Not Found
          </h1>
          <p className="text-foreground-muted">
            Could not find {owner}/{repo}
          </p>
        </div>
      </div>
    );
  }

  const defaultBranch = repoData.default_branch;

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-[var(--border-color)] bg-[var(--background-secondary)]">
        <div className="max-w-7xl mx-auto px-4 py-4">
          {/* Repo name and stats */}
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Link
                href={`/${owner}`}
                className="text-neon-cyan hover:text-neon-pink transition-colors text-lg"
              >
                {owner}
              </Link>
              <span className="text-foreground-muted">/</span>
              <Link
                href={`/${owner}/${repo}`}
                className="text-foreground font-semibold text-lg hover:text-neon-cyan transition-colors"
              >
                {repo}
              </Link>
              {repoData.private && (
                <span className="text-xs px-2 py-0.5 rounded-full border border-[var(--border-color)] text-foreground-muted">
                  Private
                </span>
              )}
            </div>

            <div className="flex items-center gap-4">
              <div className="flex items-center gap-1 text-sm text-foreground-muted">
                <Star className="w-4 h-4 text-neon-yellow" />
                <span>{formatCount(repoData.stargazers_count)}</span>
              </div>
              <div className="flex items-center gap-1 text-sm text-foreground-muted">
                <GitFork className="w-4 h-4 text-neon-cyan" />
                <span>{formatCount(repoData.forks_count)}</span>
              </div>
              <div className="flex items-center gap-1 text-sm text-foreground-muted">
                <Eye className="w-4 h-4 text-neon-purple" />
                <span>{formatCount(repoData.watchers_count)}</span>
              </div>
              <a
                href={repoData.html_url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-md border border-[var(--border-color)] text-foreground-muted hover:text-neon-cyan hover:border-neon-cyan transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open on GitHub
              </a>
            </div>
          </div>

          {/* Description */}
          {repoData.description && (
            <p className="text-sm text-foreground-muted mb-4">
              {repoData.description}
            </p>
          )}

          {/* Navigation tabs */}
          <nav className="flex items-center gap-1 -mb-[1px]">
            <Link
              href={`/${owner}/${repo}/tree/${defaultBranch}`}
              className="flex items-center gap-2 px-4 py-2 text-sm border-b-2 border-neon-cyan text-neon-cyan transition-colors"
            >
              <Code className="w-4 h-4" />
              Code
            </Link>
            <span className="flex items-center gap-2 px-4 py-2 text-sm text-foreground-muted cursor-not-allowed opacity-50">
              <CircleDot className="w-4 h-4" />
              Issues
            </span>
            <span className="flex items-center gap-2 px-4 py-2 text-sm text-foreground-muted cursor-not-allowed opacity-50">
              <GitPullRequest className="w-4 h-4" />
              Pull Requests
            </span>
            <span className="flex items-center gap-2 px-4 py-2 text-sm text-foreground-muted cursor-not-allowed opacity-50">
              <Play className="w-4 h-4" />
              Actions
            </span>
          </nav>
        </div>
      </header>

      {/* Main content */}
      <main className="max-w-7xl mx-auto px-4 py-6">{children}</main>
    </div>
  );
}
