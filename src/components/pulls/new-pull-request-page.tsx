import { CreatePRForm } from "@/components/pulls/create-pr-form";
import type { NewPullRequestPage as NewPullRequestPageData } from "@/generated/api-types";

export function NewPullRequestPage({
  owner,
  repo,
  defaultBranch,
}: NewPullRequestPageData & { owner: string; repo: string }) {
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
