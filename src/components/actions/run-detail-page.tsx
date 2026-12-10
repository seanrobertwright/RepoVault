"use client";
import { RunDetail } from "@/components/actions/run-detail";
import { ArtifactList } from "@/components/actions/artifact-list";

export function RunDetailPage({
  owner,
  repo,
  runId,
}: {
  owner: string;
  repo: string;
  runId: string;
}) {
  return (
    <div>
      <RunDetail owner={owner} repo={repo} runId={runId} />
      <ArtifactList owner={owner} repo={repo} runId={runId} />
    </div>
  );
}
