import { createFileRoute } from "@tanstack/react-router";
import { WorkflowRunsPage } from "@/components/actions/workflow-runs-page";
import { requireNumbers } from "../../../../number-params";

export const Route = createFileRoute("/$owner/$repo/actions/workflows/$workflowId")({
  beforeLoad: ({ params }) => requireNumbers(params.workflowId),
  remountDeps: ({ params }) => params,
  component: WorkflowPage,
});

function WorkflowPage() {
  const { owner, repo, workflowId } = Route.useParams();
  return <WorkflowRunsPage owner={owner} repo={repo} workflowId={workflowId} />;
}
