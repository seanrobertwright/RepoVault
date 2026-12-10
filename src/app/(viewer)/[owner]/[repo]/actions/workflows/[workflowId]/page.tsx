import { WorkflowRunsPage } from "@/components/actions/workflow-runs-page";

export default async function Page({ params }: { params: Promise<{ owner: string; repo: string; workflowId: string }> }) {
  const { owner, repo, workflowId } = await params;
  return <WorkflowRunsPage owner={owner} repo={repo} workflowId={workflowId} />;
}
