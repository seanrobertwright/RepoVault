import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  const days = parseInt(req.nextUrl.searchParams.get("days") || "30");
  if (!owner || !repo) {
    return NextResponse.json({ error: "owner and repo required" }, { status: 400 });
  }
  const identifierShape = /^[\w.-]+$/;
  if (!identifierShape.test(owner) || !identifierShape.test(repo)) {
    return NextResponse.json({ error: "Invalid repo identifier" }, { status: 400 });
  }

  const since = new Date(Date.now() - days * 86400000).toISOString();

  // Fetch data in parallel
  const [deploymentsRes, commitsRes, pullsRes] = await Promise.all([
    octokit.rest.repos.listDeployments({ owner, repo, per_page: 100 }).catch(() => ({ data: [] })),
    octokit.rest.repos.listCommits({ owner, repo, since, per_page: 100 }).catch(() => ({ data: [] })),
    octokit.rest.pulls.list({ owner, repo, state: "closed", sort: "updated", direction: "desc", per_page: 100 }).catch(() => ({ data: [] })),
  ]);

  const deployments = deploymentsRes.data || [];
  const commits = commitsRes.data || [];
  const pulls = (pullsRes.data || []).filter((pr: { merged_at: string | null }) => pr.merged_at);

  // --- Deployment Frequency ---
  const recentDeployments = deployments.filter(
    (d: { created_at: string }) => new Date(d.created_at) >= new Date(since)
  );
  const deploymentFrequency = recentDeployments.length / Math.max(days / 7, 1); // per week

  // --- Lead Time for Changes ---
  const leadTimes: number[] = [];
  for (const pr of pulls) {
    if (pr.merged_at && pr.created_at) {
      const lead = new Date(pr.merged_at).getTime() - new Date(pr.created_at).getTime();
      leadTimes.push(lead / 3600000); // hours
    }
  }
  const avgLeadTimeHours = leadTimes.length > 0
    ? leadTimes.reduce((a, b) => a + b, 0) / leadTimes.length
    : 0;

  // --- Change Failure Rate ---
  const deploymentStatuses = await Promise.all(
    recentDeployments.slice(0, 20).map(async (d: { id: number }) => {
      try {
        const { data } = await octokit.rest.repos.listDeploymentStatuses({
          owner, repo, deployment_id: d.id, per_page: 1,
        });
        return data[0]?.state || "unknown";
      } catch { return "unknown"; }
    })
  );
  const failedDeployments = deploymentStatuses.filter(s => s === "failure" || s === "error").length;
  const changeFailureRate = recentDeployments.length > 0
    ? failedDeployments / recentDeployments.length
    : 0;

  // --- Bus Factor ---
  const authorCounts: Record<string, number> = {};
  for (const c of commits) {
    const author = c.author?.login || c.commit?.author?.name || "unknown";
    authorCounts[author] = (authorCounts[author] || 0) + 1;
  }
  const sortedAuthors = Object.entries(authorCounts).sort((a, b) => b[1] - a[1]);
  const totalCommits = commits.length;
  let busFactor = 0;
  let cumulative = 0;
  for (const [, count] of sortedAuthors) {
    busFactor++;
    cumulative += count;
    if (cumulative >= totalCommits * 0.5) break;
  }

  return NextResponse.json({
    period: { days, since },
    deploymentFrequency: { perWeek: Math.round(deploymentFrequency * 10) / 10, total: recentDeployments.length },
    leadTime: { avgHours: Math.round(avgLeadTimeHours * 10) / 10, samples: leadTimes.length },
    changeFailureRate: { rate: Math.round(changeFailureRate * 100), totalDeployments: recentDeployments.length, failed: failedDeployments },
    busFactor: { factor: busFactor, topContributors: sortedAuthors.slice(0, 5).map(([name, count]) => ({ name, commits: count })) },
    commits: { total: totalCommits, authors: sortedAuthors.length },
  });
});
