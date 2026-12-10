import { createFileRoute } from "@tanstack/react-router";
import { JobDetail } from "@/components/actions/job-detail";
import { requireNumbers } from "../../../../../../number-params";

export const Route = createFileRoute("/$owner/$repo/actions/runs/$runId/jobs/$jobId")({
  beforeLoad: ({ params }) => requireNumbers(params.runId, params.jobId),
  // Another job's page starts with only the end of its log.
  remountDeps: ({ params }) => params,
  component: JobPage,
});

function JobPage() {
  const { owner, repo, runId, jobId } = Route.useParams();
  return <JobDetail owner={owner} repo={repo} runId={runId} jobId={jobId} />;
}
