"use client";
import { use } from "react";
import { SecretsManager } from "@/components/actions/secrets-manager";
import { VariablesManager } from "@/components/actions/variables-manager";
import { EnvironmentsList } from "@/components/actions/environments-list";
import { RunnersList } from "@/components/actions/runners-list";

export default function ActionsSettingsPage({
  params,
}: {
  params: Promise<{ owner: string; repo: string }>;
}) {
  const { owner, repo } = use(params);
  return (
    <div>
      <div className="border-b border-gray-800 p-4">
        <h2 className="text-lg font-semibold text-white">Actions Settings</h2>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-0 divide-x divide-gray-800">
        <div>
          <SecretsManager owner={owner} repo={repo} />
          <VariablesManager owner={owner} repo={repo} />
        </div>
        <div>
          <EnvironmentsList owner={owner} repo={repo} />
          <RunnersList owner={owner} repo={repo} />
        </div>
      </div>
    </div>
  );
}
