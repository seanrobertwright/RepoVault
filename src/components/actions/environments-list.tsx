"use client";
import { useEnvironments } from "@/hooks/use-actions";
import { Shield } from "lucide-react";
import { fromGitHub } from "@/lib/github-json";

export function EnvironmentsList({ owner, repo }: { owner: string; repo: string }) {
  const { data, isLoading } = useEnvironments(owner, repo);
  if (isLoading) return <div className="p-4 text-gray-400">Loading...</div>;

  const environments = (data?.environments ?? []).map((environment) =>
    fromGitHub<{ id: number; name: string; protection_rules?: { type: string }[] }>(environment),
  );

  return (
    <div>
      <div className="p-4 border-b border-gray-800">
        <h3 className="text-sm font-medium text-gray-400">Environments</h3>
      </div>
      <div className="divide-y divide-gray-800">
        {environments.map((env) => (
          <div key={env.id} className="flex items-center gap-3 px-4 py-3">
            <Shield className="w-4 h-4 text-green-400" />
            <div>
              <div className="text-white">{env.name}</div>
              {env.protection_rules && env.protection_rules.length > 0 && (
                <div className="text-xs text-gray-500">
                  {env.protection_rules.length} protection rule(s)
                </div>
              )}
            </div>
          </div>
        ))}
        {environments.length === 0 && (
          <div className="p-4 text-gray-500 text-sm">No environments configured</div>
        )}
      </div>
    </div>
  );
}
