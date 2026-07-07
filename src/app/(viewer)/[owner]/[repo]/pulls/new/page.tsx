import { auth, getGitHubAccessToken, type SessionWithToken } from "@/lib/auth";
import { redirect } from "next/navigation";
import { CreatePRForm } from "@/components/pulls/create-pr-form";

export default async function NewPullRequestPage({
  params,
}: {
  params: Promise<{ owner: string; repo: string }>;
}) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.user?.id) redirect("/login");
  const accessToken = await getGitHubAccessToken(session.user.id);
  if (!accessToken) redirect("/login");

  const { owner, repo } = await params;

  // Fetch default branch
  const res = await fetch(
    `https://api.github.com/repos/${owner}/${repo}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  const repoData = await res.json();
  const defaultBranch = repoData.default_branch || "main";

  return (
    <div className="max-w-4xl mx-auto p-6">
      <h1 className="text-2xl font-bold text-foreground mb-6">
        New Pull Request
      </h1>
      <CreatePRForm
        owner={owner}
        repo={repo}
        defaultBranch={defaultBranch}
      />
    </div>
  );
}
