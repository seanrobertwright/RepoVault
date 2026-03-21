"use client";
import { use } from "react";
import { WorkflowList } from "@/components/actions/workflow-list";
import { RunList } from "@/components/actions/run-list";

export default function ActionsPage({ params }: { params: Promise<{ owner: string; repo: string }> }) {
  const { owner, repo } = use(params);
  return (
    <div>
      <div className="border-b border-gray-800 p-4">
        <h2 className="text-lg font-semibold text-white">Actions</h2>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-0">
        <div className="lg:col-span-1 border-r border-gray-800">
          <div className="p-3 text-sm font-medium text-gray-400 border-b border-gray-800">Workflows</div>
          <WorkflowList owner={owner} repo={repo} />
        </div>
        <div className="lg:col-span-2">
          <div className="p-3 text-sm font-medium text-gray-400 border-b border-gray-800">Recent Runs</div>
          <RunList owner={owner} repo={repo} />
        </div>
      </div>
    </div>
  );
}
