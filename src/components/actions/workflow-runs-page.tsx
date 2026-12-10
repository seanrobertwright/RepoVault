"use client";
import { RunList } from "@/components/actions/run-list";

export function WorkflowRunsPage({
  owner,
  repo,
  workflowId,
}: {
  owner: string;
  repo: string;
  workflowId: string;
}) {
  return (
    <div>
      <div className="border-b border-gray-800 p-4">
        <h2 className="text-lg font-semibold text-white">Workflow Runs</h2>
      </div>
      <RunList owner={owner} repo={repo} workflowId={workflowId} />
    </div>
  );
}
