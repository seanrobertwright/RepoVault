"use client";
import { use } from "react";
import { JobDetail } from "@/components/actions/job-detail";

export default function JobDetailPage({
  params,
}: {
  params: Promise<{ owner: string; repo: string; runId: string; jobId: string }>;
}) {
  const { owner, repo, runId, jobId } = use(params);
  return <JobDetail owner={owner} repo={repo} runId={runId} jobId={jobId} />;
}
