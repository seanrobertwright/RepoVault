import { createFileRoute } from "@tanstack/react-router";
import { WorkflowRunsPage } from "@/components/actions/workflow-runs-page";
import { workflowRunsQuery } from "@/hooks/use-actions";
import { requireNumbers } from "../../../../number-params";
import { loadPage } from "../../../../pages";

export const Route = createFileRoute("/$owner/$repo/actions/workflows/$workflowId")({
  beforeLoad: ({ params }) => requireNumbers(params.workflowId),
  loader: ({ context, location, params: { owner, repo, workflowId } }) =>
    loadPage(context.queryClient, workflowRunsQuery(owner, repo, { workflowId }), location),
  remountDeps: ({ params }) => params,
  component: WorkflowPage,
});

function WorkflowPage() {
  const { owner, repo, workflowId } = Route.useParams();
  return <WorkflowRunsPage owner={owner} repo={repo} workflowId={workflowId} />;
}
