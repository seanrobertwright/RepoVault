import { auth, SessionWithToken } from "@/lib/auth";
import { createGitHubClient } from "@/lib/github-client";
import { redirect } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Star, GitFork, Eye, Scale, Calendar, ExternalLink } from "lucide-react";
import { DORAMetrics } from "@/components/ai/dora-metrics";
import { SecurityOverview } from "@/components/ai/security-overview";

function formatCount(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

interface RepoOverviewData {
  description?: string;
  stargazers_count: number;
  forks_count: number;
  subscribers_count?: number;
  license?: { name: string };
  pushed_at?: string;
  topics?: string[];
  homepage?: string;
  html_url: string;
}

function timeAgo(date: string): string {
  const seconds = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  const intervals = [
    { label: "year", seconds: 31536000 },
    { label: "month", seconds: 2592000 },
    { label: "day", seconds: 86400 },
    { label: "hour", seconds: 3600 },
    { label: "minute", seconds: 60 },
  ];
  for (const { label, seconds: s } of intervals) {
    const count = Math.floor(seconds / s);
    if (count >= 1) return `${count} ${label}${count > 1 ? "s" : ""} ago`;
  }
  return "just now";
}

export default async function RepoOverviewPage({
  params,
}: {
  params: Promise<{ owner: string; repo: string }>;
}) {
  const { owner, repo } = await params;

  const session = (await auth()) as SessionWithToken | null;
  if (!session?.accessToken) redirect("/login");

  const octokit = createGitHubClient(session.accessToken);

  // Fetch repo data + README in parallel
  let repoData: RepoOverviewData | null = null;
  let readmeContent: string | null = null;

  try {
    const [repoRes, readmeRes] = await Promise.allSettled([
      octokit.rest.repos.get({ owner, repo }),
      octokit.rest.repos.getReadme({ owner, repo }),
    ]);

    if (repoRes.status === "fulfilled") {
      repoData = repoRes.value.data as unknown as RepoOverviewData;
    }

    if (readmeRes.status === "fulfilled") {
      const data = readmeRes.value.data as { content?: string; encoding?: string };
      if (data.content && data.encoding === "base64") {
        readmeContent = Buffer.from(data.content, "base64").toString("utf-8");
      }
    }
  } catch {
    // ignore
  }

  return (
    <div className="flex flex-col lg:flex-row gap-6">
      {/* Main content - README */}
      <div className="flex-1 min-w-0">
        {readmeContent ? (
          <div className="border border-border rounded-xl bg-secondary overflow-hidden">
            <div className="px-4 py-3 border-b border-border bg-card">
              <h2 className="text-sm font-semibold text-foreground">README.md</h2>
            </div>
            <div className="p-6 prose prose-invert prose-sm max-w-none
              prose-headings:text-foreground prose-headings:border-b prose-headings:border-border prose-headings:pb-2
              prose-p:text-muted-foreground prose-a:text-primary prose-strong:text-foreground
              prose-code:text-destructive prose-code:bg-accent prose-code:px-1.5 prose-code:py-0.5 prose-code:rounded
              prose-pre:bg-background prose-pre:border prose-pre:border-border
              prose-li:text-muted-foreground prose-blockquote:border-border prose-blockquote:text-muted-foreground
              prose-hr:border-border prose-img:rounded-lg">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {readmeContent}
              </ReactMarkdown>
            </div>
          </div>
        ) : (
          <div className="border border-border rounded-xl bg-secondary p-8 text-center">
            <p className="text-muted-foreground">No README found</p>
          </div>
        )}
      </div>

      {/* Sidebar */}
      {repoData && (
        <div className="w-full lg:w-[280px] flex-shrink-0 space-y-4">
          {/* About */}
          {repoData.description && (
            <div className="border border-border rounded-xl bg-secondary p-4">
              <h3 className="text-sm font-semibold text-foreground mb-2">About</h3>
              <p className="text-sm text-muted-foreground">{repoData.description}</p>
            </div>
          )}

          {/* Stats */}
          <div className="border border-border rounded-xl bg-secondary p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm">
              <Star className="w-4 h-4 text-destructive" />
              <span className="text-foreground">{formatCount(repoData.stargazers_count)}</span>
              <span className="text-muted-foreground">stars</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <GitFork className="w-4 h-4 text-primary" />
              <span className="text-foreground">{formatCount(repoData.forks_count)}</span>
              <span className="text-muted-foreground">forks</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <Eye className="w-4 h-4 text-ring" />
              <span className="text-foreground">{formatCount(repoData.subscribers_count || 0)}</span>
              <span className="text-muted-foreground">watchers</span>
            </div>
            {repoData.license && (
              <div className="flex items-center gap-2 text-sm">
                <Scale className="w-4 h-4 text-chart-5" />
                <span className="text-foreground">{repoData.license.name}</span>
              </div>
            )}
            {repoData.pushed_at && (
              <div className="flex items-center gap-2 text-sm">
                <Calendar className="w-4 h-4 text-muted-foreground" />
                <span className="text-muted-foreground">Updated {timeAgo(repoData.pushed_at)}</span>
              </div>
            )}
          </div>

          {/* Topics */}
          {repoData.topics && repoData.topics.length > 0 && (
            <div className="border border-border rounded-xl bg-secondary p-4">
              <h3 className="text-sm font-semibold text-foreground mb-2">Topics</h3>
              <div className="flex flex-wrap gap-1.5">
                {repoData.topics.map((topic) => (
                  <span
                    key={topic}
                    className="px-2 py-0.5 text-xs rounded-full bg-primary//10 border border-primary/20 text-primary"
                  >
                    {topic}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Links */}
          <div className="border border-border rounded-xl bg-secondary p-4 space-y-2">
            {repoData.homepage && (
              <a
                href={repoData.homepage}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 text-sm text-primary hover:underline"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                {repoData.homepage.replace(/^https?:\/\//, "")}
              </a>
            )}
            <a
              href={repoData.html_url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 text-sm text-muted-foreground hover:text-primary"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              View on GitHub
            </a>
          </div>

          {/* DORA Metrics */}
          <div className="border border-border rounded-xl bg-secondary p-4">
            <DORAMetrics owner={owner} repo={repo} />
          </div>

          {/* Security Overview */}
          <div className="border border-border rounded-xl bg-secondary p-4">
            <SecurityOverview owner={owner} repo={repo} />
          </div>
        </div>
      )}
    </div>
  );
}
