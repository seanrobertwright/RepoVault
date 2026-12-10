import { createFileRoute } from "@tanstack/react-router";
import { RunDetailPage } from "@/components/actions/run-detail-page";
import { requireNumbers } from "../../../../../number-params";

export const Route = createFileRoute("/$owner/$repo/actions/runs/$runId/")({
  beforeLoad: ({ params }) => requireNumbers(params.runId),
  // Another run's page starts without this one's loaded log.
  remountDeps: ({ params }) => params,
  component: RunPage,
});

function RunPage() {
  const { owner, repo, runId } = Route.useParams();
  return <RunDetailPage owner={owner} repo={repo} runId={runId} />;
}
