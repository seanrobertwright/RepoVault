import { auth, getGitHubAccessToken, SessionWithToken } from "@/lib/auth";
import { createGitHubClient } from "@/lib/github-client";
import { redirect } from "next/navigation";
import { GitBranch, Shield, Star } from "lucide-react";

export default async function BranchesPage({
  params,
}: {
  params: Promise<{ owner: string; repo: string }>;
}) {
  const { owner, repo } = await params;

  const session = (await auth()) as SessionWithToken | null;
  if (!session?.user?.id) {
    redirect("/login");
  }
  const accessToken = await getGitHubAccessToken(session.user.id);
  if (!accessToken) {
    redirect("/login");
  }

  const octokit = createGitHubClient(accessToken);

  let branches;
  let defaultBranch: string;

  try {
    const [branchRes, repoRes] = await Promise.all([
      octokit.rest.repos.listBranches({ owner, repo, per_page: 100 }),
      octokit.rest.repos.get({ owner, repo }),
    ]);
    branches = branchRes.data;
    defaultBranch = repoRes.data.default_branch;
  } catch {
    return (
      <div className="text-center py-16">
        <h2 className="text-lg font-semibold text-neon-pink text-glow-pink mb-1">
          Failed to load branches
        </h2>
        <p className="text-foreground-muted text-sm">
          Could not fetch branches for {owner}/{repo}
        </p>
      </div>
    );
  }

  // Sort: default branch first, then alphabetical
  const sorted = [...branches].sort((a, b) => {
    if (a.name === defaultBranch) return -1;
    if (b.name === defaultBranch) return 1;
    return a.name.localeCompare(b.name);
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-foreground flex items-center gap-2">
          <GitBranch className="w-5 h-5 text-neon-cyan" />
          Branches
        </h1>
        <span className="text-sm text-foreground-muted">
          {branches.length} branch{branches.length !== 1 ? "es" : ""}
        </span>
      </div>

      <div className="border border-[var(--border-color)] rounded-lg overflow-hidden">
        {sorted.map((branch, i) => (
          <div
            key={branch.name}
            className={`flex items-center justify-between px-4 py-3 hover:bg-[var(--background-secondary)] transition-colors ${
              i !== sorted.length - 1 ? "border-b border-[var(--border-color)]" : ""
            }`}
          >
            <div className="flex items-center gap-3">
              <GitBranch className="w-4 h-4 text-neon-cyan" />
              <span className="font-mono text-sm text-foreground">{branch.name}</span>
              {branch.name === defaultBranch && (
                <span className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-neon-green/10 border border-neon-green/30 text-neon-green">
                  <Star className="w-3 h-3" />
                  default
                </span>
              )}
              {branch.protected && (
                <span className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-neon-orange/10 border border-neon-orange/30 text-neon-orange">
                  <Shield className="w-3 h-3" />
                  protected
                </span>
              )}
            </div>
          </div>
        ))}
      </div>

      {branches.length === 0 && (
        <div className="text-center py-16 text-foreground-muted">
          No branches found
        </div>
      )}
    </div>
  );
}
