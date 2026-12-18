"use client";
import { useArtifacts, useDownloadArtifact } from "@/hooks/use-actions";
import { Download } from "lucide-react";
import { fromGitHub } from "@/lib/github-json";

export function ArtifactList({ owner, repo, runId }: { owner: string; repo: string; runId: string }) {
  const { data, isLoading } = useArtifacts(owner, repo, runId);
  const download = useDownloadArtifact(owner, repo);

  if (isLoading) return <div className="p-4 text-gray-400">Loading artifacts...</div>;

  const artifacts = (data?.artifacts ?? []).map((artifact) =>
    fromGitHub<{ id: number; name: string; size_in_bytes: number; expired: boolean; created_at: string }>(artifact),
  );
  if (artifacts.length === 0) return null;

  return (
    <div className="border-t border-gray-800 p-4">
      <h3 className="text-sm font-medium text-gray-400 mb-3">Artifacts</h3>
      {download.isError && (
        <p role="alert" className="text-sm text-red-400 mb-2">
          The artifact couldn&apos;t be downloaded.
        </p>
      )}
      <div className="space-y-2">
        {artifacts.map((a) => (
          <div key={a.id} className="flex items-center justify-between p-3 bg-gray-800/50 rounded-lg">
            <div>
              <div className="text-white">{a.name}</div>
              <div className="text-sm text-gray-500">
                {(a.size_in_bytes / 1024 / 1024).toFixed(1)} MB
                {a.expired && " · Expired"}
              </div>
            </div>
            {!a.expired && (
              <button
                type="button"
                aria-label={`Download ${a.name}`}
                onClick={() => download.mutate(a.id)}
                disabled={download.isPending}
                className="text-blue-400 hover:text-blue-300"
              >
                <Download className="w-4 h-4" />
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
