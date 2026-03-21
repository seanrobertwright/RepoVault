"use client";
import { use } from "react";
import { RunDetail } from "@/components/actions/run-detail";
import { ArtifactList } from "@/components/actions/artifact-list";

export default function RunDetailPage({
  params,
}: {
  params: Promise<{ owner: string; repo: string; runId: string }>;
}) {
  const { owner, repo, runId } = use(params);
  return (
    <div>
      <RunDetail owner={owner} repo={repo} runId={runId} />
      <ArtifactList owner={owner} repo={repo} runId={runId} />
    </div>
  );
}
