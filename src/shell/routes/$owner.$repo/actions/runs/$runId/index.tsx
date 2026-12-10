import { createFileRoute } from "@tanstack/react-router";
import { RunDetailPage } from "@/components/actions/run-detail-page";
import { runQuery } from "@/hooks/use-actions";
import { requireNumbers } from "../../../../../number-params";
import { loadPage } from "../../../../../pages";

export const Route = createFileRoute("/$owner/$repo/actions/runs/$runId/")({
  beforeLoad: ({ params }) => requireNumbers(params.runId),
  loader: ({ context, location, params: { owner, repo, runId } }) =>
    loadPage(context.queryClient, runQuery(owner, repo, runId), location),
  // Another run's page starts without this one's loaded log.
  remountDeps: ({ params }) => params,
  component: RunPage,
});

function RunPage() {
  const { owner, repo, runId } = Route.useParams();
  return <RunDetailPage owner={owner} repo={repo} runId={runId} />;
}
