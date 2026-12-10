import { Star, GitFork, Eye, Scale, Calendar, ExternalLink } from "lucide-react";
import { timeAgoLong as timeAgo, formatCount } from "@/lib/format";
import { DORAMetrics } from "@/components/ai/dora-metrics";
import { SecurityOverview } from "@/components/ai/security-overview";
import { ReadmeCard } from "@/components/viewer/readme-card";

/** The props of a repo's home page, which `GET /api/pages/viewer/overview` returns. */
export interface RepoOverviewPageData {
  repo: {
    description: string | null;
    stargazersCount: number;
    forksCount: number;
    watchersCount: number;
    license: string | null;
    pushedAt: string | null;
    topics: string[];
    homepage: string | null;
    url: string;
  };
  readme: string | null;
}

/**
 * A link for a homepage. The repo's owner can write anything there, so whatever is not
 * a web address already, such as "example.com", is read as one.
 */
const webAddress = (homepage: string) =>
  /^https?:\/\//i.test(homepage) ? homepage : `https://${homepage}`;

export function RepoOverview({
  owner,
  name,
  repo,
  readme,
}: RepoOverviewPageData & { owner: string; name: string }) {
  return (
    <div className="flex flex-col lg:flex-row gap-6">
      {/* Main content - README */}
      <div className="flex-1 min-w-0">
        {readme ? (
          <ReadmeCard readme={readme} />
        ) : (
          <div className="border border-border rounded-xl bg-secondary p-8 text-center">
            <p className="text-muted-foreground">No README found</p>
          </div>
        )}
      </div>

      {/* Sidebar */}
      <div className="w-full lg:w-[280px] flex-shrink-0 space-y-4">
        {/* About */}
        {repo.description && (
          <div className="border border-border rounded-xl bg-secondary p-4">
            <h3 className="text-sm font-semibold text-foreground mb-2">About</h3>
            <p className="text-sm text-muted-foreground">{repo.description}</p>
          </div>
        )}

        {/* Stats */}
        <div className="border border-border rounded-xl bg-secondary p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm">
            <Star className="w-4 h-4 text-destructive" />
            <span className="text-foreground">{formatCount(repo.stargazersCount)}</span>
            <span className="text-muted-foreground">stars</span>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <GitFork className="w-4 h-4 text-primary" />
            <span className="text-foreground">{formatCount(repo.forksCount)}</span>
            <span className="text-muted-foreground">forks</span>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <Eye className="w-4 h-4 text-ring" />
            <span className="text-foreground">{formatCount(repo.watchersCount)}</span>
            <span className="text-muted-foreground">watchers</span>
          </div>
          {repo.license && (
            <div className="flex items-center gap-2 text-sm">
              <Scale className="w-4 h-4 text-chart-5" />
              <span className="text-foreground">{repo.license}</span>
            </div>
          )}
          {repo.pushedAt && (
            <div className="flex items-center gap-2 text-sm">
              <Calendar className="w-4 h-4 text-muted-foreground" />
              <span className="text-muted-foreground">Updated {timeAgo(repo.pushedAt)}</span>
            </div>
          )}
        </div>

        {/* Topics */}
        {repo.topics.length > 0 && (
          <div className="border border-border rounded-xl bg-secondary p-4">
            <h3 className="text-sm font-semibold text-foreground mb-2">Topics</h3>
            <div className="flex flex-wrap gap-1.5">
              {repo.topics.map((topic) => (
                <span
                  key={topic}
                  className="px-2 py-0.5 text-xs rounded-full bg-primary/10 border border-primary/20 text-primary"
                >
                  {topic}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Links */}
        <div className="border border-border rounded-xl bg-secondary p-4 space-y-2">
          {repo.homepage && (
            <a
              href={webAddress(repo.homepage)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 text-sm text-primary hover:underline"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              {repo.homepage.replace(/^https?:\/\//i, "")}
            </a>
          )}
          <a
            href={repo.url}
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
          <DORAMetrics owner={owner} repo={name} />
        </div>

        {/* Security Overview */}
        <div className="border border-border rounded-xl bg-secondary p-4">
          <SecurityOverview owner={owner} repo={name} />
        </div>
      </div>
    </div>
  );
}
