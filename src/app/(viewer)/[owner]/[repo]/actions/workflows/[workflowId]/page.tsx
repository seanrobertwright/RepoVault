import { notFound } from "next/navigation";
import { WorkflowRunsPage } from "@/components/actions/workflow-runs-page";
import { parseItemNumber } from "@/lib/item-number";
import type { RepoAddress } from "@/lib/repo-code-address";

export default async function Page({
  params,
}: {
  params: Promise<RepoAddress & { workflowId: string }>;
}) {
  const { owner, repo, workflowId } = await params;
  if (parseItemNumber(workflowId) === null) notFound();
  return <WorkflowRunsPage owner={owner} repo={repo} workflowId={workflowId} />;
}
