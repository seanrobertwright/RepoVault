import { auth, SessionWithToken } from "@/lib/auth";
import { createGitHubClient } from "@/lib/github-client";
import { redirect } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Star,
  GitFork,
  Eye,
  Scale,
  Calendar,
  Globe,
  Code,
  Tag,
} from "lucide-react";

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default async function RepoOverviewPage({
  params,
}: {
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
      <div className="text-center py-16">
        <h2 className="text-lg font-semibold text-neon-pink text-glow-pink">
          Failed to load repository
        </h2>
      </div>
    );
  }

  // Fetch README
  let readmeContent: string | null = null;
  try {
    const { data } = await octokit.rest.repos.getReadme({ owner, repo });
    if (data.content && data.encoding === "base64") {
      readmeContent = Buffer.from(data.content, "base64").toString("utf-8");
    }
  } catch {
    // No README found
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-6">
      {/* Main content - README */}
      <div>
        {readmeContent ? (
          <div className="border border-[var(--border-color)] rounded-lg overflow-hidden">
            <div className="px-4 py-3 bg-[var(--background-secondary)] border-b border-[var(--border-color)]">
              <span className="text-sm font-medium text-foreground">README.md</span>
            </div>
            <div className="p-6 prose prose-invert max-w-none [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:text-foreground [&_h1]:border-b [&_h1]:border-[var(--border-color)] [&_h1]:pb-2 [&_h1]:mb-4 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-foreground [&_h2]:mt-6 [&_h2]:mb-3 [&_h3]:text-lg [&_h3]:font-medium [&_h3]:text-foreground [&_p]:text-sm [&_p]:text-foreground-muted [&_p]:leading-relaxed [&_p]:mb-3 [&_a]:text-neon-cyan [&_a]:no-underline [&_a:hover]:text-neon-pink [&_code]:text-neon-green [&_code]:bg-[var(--background-secondary)] [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:rounded [&_code]:text-xs [&_pre]:bg-[var(--background-secondary)] [&_pre]:rounded-lg [&_pre]:p-4 [&_pre]:overflow-x-auto [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_ul]:text-sm [&_ul]:text-foreground-muted [&_ol]:text-sm [&_ol]:text-foreground-muted [&_li]:mb-1 [&_blockquote]:border-l-2 [&_blockquote]:border-neon-purple [&_blockquote]:pl-4 [&_blockquote]:text-foreground-muted [&_table]:text-sm [&_th]:text-left [&_th]:px-3 [&_th]:py-2 [&_th]:border-b [&_th]:border-[var(--border-color)] [&_td]:px-3 [&_td]:py-2 [&_td]:border-b [&_td]:border-[var(--border-color)] [&_img]:max-w-full [&_img]:rounded-lg [&_hr]:border-[var(--border-color)]">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {readmeContent}
              </ReactMarkdown>
            </div>
          </div>
        ) : (
          <div className="border border-[var(--border-color)] rounded-lg p-8 text-center bg-[var(--background-card)]">
            <p className="text-foreground-muted">
              No README found for this repository.
            </p>
          </div>
        )}
      </div>

      {/* Sidebar */}
      <aside className="space-y-4">
        {/* About */}
        <div className="border border-[var(--border-color)] rounded-lg p-4 bg-[var(--background-card)]">
          <h3 className="text-sm font-semibold text-foreground mb-3">About</h3>
          {repoData.description && (
            <p className="text-sm text-foreground-muted mb-3">{repoData.description}</p>
          )}

          {repoData.homepage && (
            <a
              href={repoData.homepage}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 text-sm text-neon-cyan hover:text-neon-pink transition-colors mb-3"
            >
              <Globe className="w-4 h-4" />
              {repoData.homepage}
            </a>
          )}

          {/* Topics */}
          {repoData.topics && repoData.topics.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-3">
              {repoData.topics.map((topic) => (
                <span
                  key={topic}
                  className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-neon-cyan/10 border border-neon-cyan/20 text-neon-cyan"
                >
                  <Tag className="w-3 h-3" />
                  {topic}
                </span>
              ))}
            </div>
          )}

          <div className="space-y-2 text-sm">
            <div className="flex items-center gap-2 text-foreground-muted">
              <Star className="w-4 h-4 text-neon-yellow" />
              <span>{repoData.stargazers_count.toLocaleString()} stars</span>
            </div>
            <div className="flex items-center gap-2 text-foreground-muted">
              <GitFork className="w-4 h-4 text-neon-cyan" />
              <span>{repoData.forks_count.toLocaleString()} forks</span>
            </div>
            <div className="flex items-center gap-2 text-foreground-muted">
              <Eye className="w-4 h-4 text-neon-purple" />
              <span>{repoData.watchers_count.toLocaleString()} watchers</span>
            </div>
            {repoData.language && (
              <div className="flex items-center gap-2 text-foreground-muted">
                <Code className="w-4 h-4 text-neon-green" />
                <span>{repoData.language}</span>
              </div>
            )}
            {repoData.license?.name && (
              <div className="flex items-center gap-2 text-foreground-muted">
                <Scale className="w-4 h-4 text-neon-orange" />
                <span>{repoData.license.name}</span>
              </div>
            )}
            <div className="flex items-center gap-2 text-foreground-muted">
              <Calendar className="w-4 h-4 text-foreground-muted" />
              <span>Created {formatDate(repoData.created_at)}</span>
            </div>
            {repoData.pushed_at && (
              <div className="flex items-center gap-2 text-foreground-muted">
                <Calendar className="w-4 h-4 text-foreground-muted" />
                <span>Last push {formatDate(repoData.pushed_at)}</span>
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
