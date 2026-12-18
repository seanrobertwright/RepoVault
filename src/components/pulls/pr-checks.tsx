"use client";

import { usePRChecks } from "@/hooks/use-pr";
import { fromGitHub } from "@/lib/github-json";
import { CheckCircle, XCircle, Clock, ExternalLink } from "lucide-react";

interface PRChecksProps {
  owner: string;
  repo: string;
  sha: string;
}

function conclusionIcon(status: string, conclusion: string | null) {
  if (conclusion === "success") {
    return <CheckCircle className="w-4 h-4 text-chart-5" />;
  }
  if (conclusion === "failure" || conclusion === "cancelled" || conclusion === "timed_out") {
    return <XCircle className="w-4 h-4 text-destructive" />;
  }
  // pending / in_progress / queued / null
  return <Clock className="w-4 h-4 text-destructive" />;
}

export function PRChecks({ owner, repo, sha }: PRChecksProps) {
  const { data, isLoading: loading, error } = usePRChecks(owner, repo, sha);
  const checks = data
    ? fromGitHub<Array<{ name: string; status: string; conclusion: string | null; html_url?: string; details_url?: string }>>(data.checkRuns)
    : [];

  if (loading) {
    return (
      <div className="bg-card border border-border rounded-xl p-4">
        <div className="h-4 w-40 bg-secondary rounded animate-pulse mb-3" />
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-6 bg-secondary rounded animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-destructive/10 border border-destructive/30 rounded-xl p-4 text-sm text-destructive">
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
    <div className="bg-card border border-border rounded-xl p-4">
      <div className="flex items-center gap-2 mb-3">
        {passed === total ? (
          <CheckCircle className="w-4 h-4 text-chart-5" />
        ) : (
          <Clock className="w-4 h-4 text-destructive" />
        )}
        <span className="text-sm font-medium text-foreground">
          {passed}/{total} checks passed
        </span>
      </div>

      <div className="space-y-1.5">
        {checks.map((check) => (
          <div
            key={check.name}
            className="flex items-center gap-2 py-1.5 px-2 rounded-lg hover:bg-secondary transition-colors"
          >
            {conclusionIcon(check.status, check.conclusion)}
            <span className="text-sm text-foreground flex-1 truncate">
              {check.name}
            </span>
            {check.details_url && (
              <a
                href={check.details_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary hover:text-primary/80 transition-colors"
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
