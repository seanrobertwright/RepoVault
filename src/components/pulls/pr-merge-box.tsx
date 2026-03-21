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
      <div className="bg-[#39ff14]/10 border border-[#39ff14]/30 rounded-xl p-4 flex items-center gap-2">
        <CheckCircle className="w-5 h-5 text-[#39ff14]" />
        <span className="text-sm font-medium text-[#39ff14]">PR merged!</span>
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
    <div className="bg-[#16162a] border border-[#2a2a3a] rounded-xl p-4">
      <div className="flex items-center gap-2 mb-3">
        <GitMerge className="w-4 h-4 text-[#b44dff]" />
        <span className="text-sm font-medium text-[#e0e0ff]">Merge pull request</span>
      </div>

      {blocked && (
        <div className="flex items-center gap-2 mb-3 text-sm text-[#ff6e27] bg-[#ff6e27]/10 border border-[#ff6e27]/20 rounded-lg px-3 py-2">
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
        <div className="flex items-center gap-2 mb-3 text-sm text-[#8888aa]">
          <span>Mergeability is being computed...</span>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 mb-3 text-sm text-[#ff2d95] bg-[#ff2d95]/10 border border-[#ff2d95]/20 rounded-lg px-3 py-2">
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
            className="w-full px-3 py-2 text-sm bg-[#12121f] border border-[#2a2a3a] rounded-lg text-[#e0e0ff] placeholder-[#8888aa] focus:outline-none focus:border-[#00f0ff]/40 resize-y"
          />
        )}
      </div>

      <div className="flex items-center gap-2">
        {/* Merge method dropdown */}
        <div className="relative">
          <button
            onClick={() => setDropdownOpen(!dropdownOpen)}
            className="flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg bg-[#12121f] border border-[#2a2a3a] text-[#e0e0ff] hover:border-[#00f0ff]/40 transition-colors"
          >
            {MERGE_METHODS.find((m) => m.value === method)?.label}
            <ChevronDown
              className={`w-3 h-3 transition-transform ${dropdownOpen ? "rotate-180" : ""}`}
            />
          </button>

          {dropdownOpen && (
            <div className="absolute bottom-full left-0 mb-1 w-56 bg-[#12121f] border border-[#2a2a3a] rounded-xl shadow-lg z-10">
              {MERGE_METHODS.map((m) => (
                <button
                  key={m.value}
                  onClick={() => {
                    setMethod(m.value);
                    setDropdownOpen(false);
                  }}
                  className={`w-full text-left px-3 py-2 text-xs hover:bg-[#16162a] transition-colors first:rounded-t-xl last:rounded-b-xl ${
                    method === m.value
                      ? "text-[#00f0ff]"
                      : "text-[#e0e0ff]"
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
              ? "bg-[#39ff14]/15 border border-[#39ff14]/30 text-[#39ff14] hover:bg-[#39ff14]/25"
              : "bg-[#2a2a3a]/50 border border-[#2a2a3a] text-[#8888aa] cursor-not-allowed opacity-60"
          }`}
        >
          <GitMerge className="w-4 h-4" />
          {loading ? "Merging..." : "Merge"}
        </button>
      </div>
    </div>
  );
}
