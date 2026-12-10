import { notFound } from "next/navigation";
import { JobDetail } from "@/components/actions/job-detail";
import { parseItemNumber } from "@/lib/item-number";
import type { RepoAddress } from "@/lib/repo-code-address";

export default async function Page({
  params,
}: {
  params: Promise<RepoAddress & { runId: string; jobId: string }>;
}) {
  const { owner, repo, runId, jobId } = await params;
  if (parseItemNumber(runId) === null || parseItemNumber(jobId) === null) notFound();
  return <JobDetail owner={owner} repo={repo} runId={runId} jobId={jobId} />;
}
