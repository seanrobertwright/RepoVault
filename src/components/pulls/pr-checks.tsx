"use client";

import { usePRChecks } from "@/hooks/use-pr";
import { CheckCircle, XCircle, Clock, ExternalLink } from "lucide-react";

interface PRChecksProps {
  owner: string;
  repo: string;
  sha: string;
}

function conclusionIcon(status: string, conclusion: string | null) {
  if (conclusion === "success") {
    return <CheckCircle className="w-4 h-4 text-[#39ff14]" />;
  }
  if (conclusion === "failure" || conclusion === "cancelled" || conclusion === "timed_out") {
    return <XCircle className="w-4 h-4 text-[#ff2d95]" />;
  }
  // pending / in_progress / queued / null
  return <Clock className="w-4 h-4 text-[#ff6e27]" />;
}

export function PRChecks({ owner, repo, sha }: PRChecksProps) {
  const { data, isLoading: loading, error } = usePRChecks(owner, repo, sha);
  const checks: Array<{ name: string; status: string; conclusion: string | null; html_url?: string; details_url?: string }> = data?.checkRuns ?? [];

  if (loading) {
    return (
      <div className="bg-[#16162a] border border-[#2a2a3a] rounded-xl p-4">
        <div className="h-4 w-40 bg-[#12121f] rounded animate-pulse mb-3" />
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-6 bg-[#12121f] rounded animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-[#ff2d95]/10 border border-[#ff2d95]/30 rounded-xl p-4 text-sm text-[#ff2d95]">
        Failed to load checks: {error?.message || "Unknown error"}
      </div>
    );
  }

  if (checks.length === 0) {
    return null;
  }

  const passed = checks.filter((c) => c.conclusion === "success").length;
  const total = checks.length;

  return (
    <div className="bg-[#16162a] border border-[#2a2a3a] rounded-xl p-4">
      <div className="flex items-center gap-2 mb-3">
        {passed === total ? (
          <CheckCircle className="w-4 h-4 text-[#39ff14]" />
        ) : (
          <Clock className="w-4 h-4 text-[#ff6e27]" />
        )}
        <span className="text-sm font-medium text-[#e0e0ff]">
          {passed}/{total} checks passed
        </span>
      </div>

      <div className="space-y-1.5">
        {checks.map((check) => (
          <div
            key={check.name}
            className="flex items-center gap-2 py-1.5 px-2 rounded-lg hover:bg-[#12121f] transition-colors"
          >
            {conclusionIcon(check.status, check.conclusion)}
            <span className="text-sm text-[#e0e0ff] flex-1 truncate">
              {check.name}
            </span>
            {check.details_url && (
              <a
                href={check.details_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#00f0ff] hover:text-[#00f0ff]/80 transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
