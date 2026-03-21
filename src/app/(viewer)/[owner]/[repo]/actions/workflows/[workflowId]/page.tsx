"use client";
import { use } from "react";
import { RunList } from "@/components/actions/run-list";

export default function WorkflowRunsPage({
  params,
}: {
  params: Promise<{ owner: string; repo: string; workflowId: string }>;
}) {
  const { owner, repo, workflowId } = use(params);
  return (
    <div>
      <div className="border-b border-gray-800 p-4">
        <h2 className="text-lg font-semibold text-white">Workflow Runs</h2>
      </div>
      <RunList owner={owner} repo={repo} workflowId={workflowId} />
    </div>
  );
}
