import { JobDetail } from "@/components/actions/job-detail";

export default async function Page({
  params,
}: {
  params: Promise<{ owner: string; repo: string; runId: string; jobId: string }>;
}) {
  const { owner, repo, runId, jobId } = await params;
  return <JobDetail owner={owner} repo={repo} runId={runId} jobId={jobId} />;
}
