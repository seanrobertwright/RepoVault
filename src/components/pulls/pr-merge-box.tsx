"use client";

import { useState } from "react";
import { useMergePR } from "@/hooks/use-pr";
import { useAISummary } from "@/hooks/use-ai";
import { GitMerge, ChevronDown, CheckCircle, AlertTriangle, Sparkles, Loader2 } from "lucide-react";

interface PRMergeBoxProps {
  owner: string;
  repo: string;
  number: number;
  pr: {
    mergeable: boolean | null;
    mergeable_state: string;
    head: { sha: string };
    merged: boolean;
    state: string;
  };
}

const MERGE_METHODS = [
  { value: "merge" as const, label: "Create a merge commit" },
  { value: "squash" as const, label: "Squash and merge" },
  { value: "rebase" as const, label: "Rebase and merge" },
];

export function PRMergeBox({ owner, repo, number, pr }: PRMergeBoxProps) {
  const [method, setMethod] = useState<"merge" | "squash" | "rebase">("merge");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [commitMsg, setCommitMsg] = useState("");
  const mergeMutation = useMergePR(owner, repo, number);
  const aiCommitMsg = useAISummary();
  const loading = mergeMutation.isPending;
  const error = mergeMutation.error;
  const success = mergeMutation.isSuccess;

  const handleSuggestCommit = () => {
    aiCommitMsg.mutate({
      feature: "commitMessage",
      content: `PR #${number}: ${pr.head?.sha || ""}`,
      systemPrompt: "Generate a concise git commit message for a PR merge. Include the PR number. One line, under 72 characters. No quotes.",
    }, {
      onSuccess: (data) => setCommitMsg(data.content.trim()),
    });
  };

  // Only render for open, unmerged PRs
  if (pr.state !== "open" || pr.merged) {
    return null;
  }

  if (success) {
    return (
      <div className="bg-chart-5//10 border border-chart-5/30 rounded-xl p-4 flex items-center gap-2">
        <CheckCircle className="w-5 h-5 text-chart-5" />
        <span className="text-sm font-medium text-chart-5">PR merged!</span>
      </div>
    );
  }

  const canMerge = pr.mergeable === true;
  const blocked = pr.mergeable === false;

  const handleMerge = () => {
    if (!canMerge || loading) return;
    mergeMutation.mutate({ merge_method: method, sha: pr.head.sha });
  };

  return (
    <div className="bg-card border border-border rounded-xl p-4">
      <div className="flex items-center gap-2 mb-3">
        <GitMerge className="w-4 h-4 text-ring" />
        <span className="text-sm font-medium text-foreground">Merge pull request</span>
      </div>

      {blocked && (
        <div className="flex items-center gap-2 mb-3 text-sm text-destructive bg-destructive//10 border border-destructive//20 rounded-lg px-3 py-2">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" />
          <span>
            Merging is blocked
            {pr.mergeable_state && pr.mergeable_state !== "unknown"
              ? ` (${pr.mergeable_state})`
              : ""}
          </span>
        </div>
      )}

      {pr.mergeable === null && (
        <div className="flex items-center gap-2 mb-3 text-sm text-muted-foreground">
          <span>Mergeability is being computed...</span>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 mb-3 text-sm text-destructive bg-destructive//10 border border-destructive/20 rounded-lg px-3 py-2">
          {error.message || "Merge failed"}
        </div>
      )}

      {/* AI commit message suggestion */}
      <div className="mb-3">
        <button
          onClick={handleSuggestCommit}
          disabled={aiCommitMsg.isPending}
          className="inline-flex items-center gap-1.5 px-2 py-1 text-xs bg-purple-600/20 border border-purple-500/30 text-purple-300 rounded hover:bg-purple-600/30 disabled:opacity-50 mb-2"
        >
          {aiCommitMsg.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
          {aiCommitMsg.isPending ? "Suggesting..." : "Suggest commit message"}
        </button>
        {aiCommitMsg.isError && (
          <p className="text-xs text-red-400 mb-1">{aiCommitMsg.error.message}</p>
        )}
        {commitMsg && (
          <textarea
            value={commitMsg}
            onChange={(e) => setCommitMsg(e.target.value)}
            rows={2}
            className="w-full px-3 py-2 text-sm bg-secondary border border-border rounded-lg text-foreground placeholder-muted-foreground focus:outline-none focus:border-primary/40 resize-y"
          />
        )}
      </div>

      <div className="flex items-center gap-2">
        {/* Merge method dropdown */}
        <div className="relative">
          <button
            onClick={() => setDropdownOpen(!dropdownOpen)}
            className="flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg bg-secondary border border-border text-foreground hover:border-primary/40 transition-colors"
          >
            {MERGE_METHODS.find((m) => m.value === method)?.label}
            <ChevronDown
              className={`w-3 h-3 transition-transform ${dropdownOpen ? "rotate-180" : ""}`}
            />
          </button>

          {dropdownOpen && (
            <div className="absolute bottom-full left-0 mb-1 w-56 bg-secondary border border-border rounded-xl shadow-lg z-10">
              {MERGE_METHODS.map((m) => (
                <button
                  key={m.value}
                  onClick={() => {
                    setMethod(m.value);
                    setDropdownOpen(false);
                  }}
                  className={`w-full text-left px-3 py-2 text-xs hover:bg-card transition-colors first:rounded-t-xl last:rounded-b-xl ${
                    method === m.value
                      ? "text-primary"
                      : "text-foreground"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Merge button */}
        <button
          onClick={handleMerge}
          disabled={!canMerge || loading}
          className={`flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg transition-all ${
            canMerge && !loading
              ? "bg-chart-5//15 border border-chart-5/30 text-chart-5 hover:bg-chart-5//25"
              : "bg-muted/50 border border-border text-muted-foreground cursor-not-allowed opacity-60"
          }`}
        >
          <GitMerge className="w-4 h-4" />
          {loading ? "Merging..." : "Merge"}
        </button>
      </div>
    </div>
  );
}
