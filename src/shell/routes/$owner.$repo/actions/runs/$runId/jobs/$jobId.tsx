import { createFileRoute, notFound } from "@tanstack/react-router";
import { JobDetail } from "@/components/actions/job-detail";
import { runJobsQuery } from "@/hooks/use-actions";
import { fromGitHub } from "@/lib/github-json";
import { requireNumbers } from "../../../../../../number-params";
import { loadPage } from "../../../../../../pages";

export const Route = createFileRoute("/$owner/$repo/actions/runs/$runId/jobs/$jobId")({
  beforeLoad: ({ params }) => requireNumbers(params.runId, params.jobId),
  loader: async ({ context, location, params: { owner, repo, runId, jobId } }) => {
    const { jobs } = await loadPage(
      context.queryClient,
      runJobsQuery(owner, repo, runId),
      location,
    );
    if (!jobs.some((job) => fromGitHub<{ id: number }>(job).id === Number(jobId))) throw notFound();
  },
  // Another job's page starts with only the end of its log.
  remountDeps: ({ params }) => params,
  component: JobPage,
});

function JobPage() {
  const { owner, repo, runId, jobId } = Route.useParams();
  return <JobDetail owner={owner} repo={repo} runId={runId} jobId={jobId} />;
}
