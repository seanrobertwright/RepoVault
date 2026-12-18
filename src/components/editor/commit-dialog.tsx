"use client";
import { useState, useId } from "react";
import { useRouter } from "@/shell/navigation";
import { X, Loader2, GitCommit } from "lucide-react";
import { useCommitFile, useCreateBranch } from "@/hooks/use-file-editor";
import { codeHref } from "@/lib/repo-code-address";
import type { BranchList } from "@/generated/api-types";
import { branchesOf } from "@/hooks/use-pr";

interface CommitDialogProps {
  owner: string;
  repo: string;
  branch: string;
  filePath: string;
  fileName: string;
  content: string;
  sha: string;
  onClose: () => void;
  onSuccess: () => void;
}

export function CommitDialog({
  owner, repo, branch, filePath, fileName, content, sha, onClose, onSuccess,
}: CommitDialogProps) {
  const router = useRouter();
  const commitFile = useCommitFile();
  const createBranch = useCreateBranch();

  const formId = useId();
  const [message, setMessage] = useState(`Update ${fileName}`);
  const [description, setDescription] = useState("");
  const [branchMode, setBranchMode] = useState<"current" | "new">("current");
  const [newBranchName, setNewBranchName] = useState("");
  const [openPR, setOpenPR] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [committing, setCommitting] = useState(false);

  const handleSubmit = async () => {
    setError(null);
    setCommitting(true);

    const fullMessage = description ? `${message}\n\n${description}` : message;
    const base64Content = btoa(unescape(encodeURIComponent(content)));

    try {
      let targetBranch = branch;

      if (branchMode === "new") {
        if (!newBranchName.trim()) {
          setError("Branch name is required");
          setCommitting(false);
          return;
        }

        const branchRes = await fetch(
          `/api/github/branches?owner=${owner}&repo=${repo}`
        );
        const branchData: BranchList = await branchRes.json();
        const currentBranchData = branchRes.ok
          ? branchesOf(branchData).find((b) => b.name === branch)
          : undefined;

        if (!currentBranchData) {
          setError("Could not find current branch");
          setCommitting(false);
          return;
        }

        await createBranch.mutateAsync({
          owner, repo,
          branch: newBranchName.trim(),
          sha: currentBranchData.commit.sha,
        });

        targetBranch = newBranchName.trim();
      }

      await commitFile.mutateAsync({
        owner, repo, path: filePath, content: base64Content,
        message: fullMessage, sha, branch: targetBranch,
      });

      onSuccess();

      if (branchMode === "new" && openPR) {
        router.push(
          `/${owner}/${repo}/pulls/new?head=${encodeURIComponent(targetBranch)}&base=${encodeURIComponent(branch)}`
        );
      } else {
        router.push(codeHref("blob", { owner, repo, branch: targetBranch, path: filePath }));
        router.refresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to commit");
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div role="presentation" className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />

      <div className="relative w-[500px] bg-secondary border border-border rounded-xl overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Commit changes</h3>
            <p className="text-xs text-muted-foreground mt-0.5">{filePath}</p>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 py-4 space-y-4">
          <div>
            <label htmlFor={`${formId}-message`} className="block text-[11px] text-muted-foreground uppercase tracking-wider mb-1">Commit message</label>
            <input id={`${formId}-message`} type="text" value={message} onChange={(e) => setMessage(e.target.value)}
              className="w-full px-3 py-2 bg-card border border-border rounded-md text-foreground text-sm focus:border-primary/50 focus:outline-none" required />
          </div>

          <div>
            <label htmlFor={`${formId}-description`} className="block text-[11px] text-muted-foreground uppercase tracking-wider mb-1">Extended description (optional)</label>
            <textarea id={`${formId}-description`} value={description} onChange={(e) => setDescription(e.target.value)}
              placeholder="Add an optional extended description..." rows={3}
              className="w-full px-3 py-2 bg-card border border-border rounded-md text-foreground text-sm placeholder-muted-foreground/50 focus:border-primary/50 focus:outline-none resize-y" />
          </div>

          <div className="space-y-2">
            <label
              className={`flex items-center gap-3 p-3 rounded-lg cursor-pointer border ${
                branchMode === "current" ? "border-primary/30 bg-primary/5" : "border-border bg-card"
              }`}>
              <input type="radio" name="branch-mode" checked={branchMode === "current"}
                onChange={() => setBranchMode("current")} className="accent-primary" />
              <span className="text-sm text-foreground">
                Commit directly to <code className="px-1.5 py-0.5 bg-primary/10 text-primary rounded text-xs font-mono">{branch}</code>
              </span>
            </label>

            <label
              className={`flex items-start gap-3 p-3 rounded-lg cursor-pointer border ${
                branchMode === "new" ? "border-primary/30 bg-primary/5" : "border-border bg-card"
              }`}>
              <input type="radio" name="branch-mode" checked={branchMode === "new"}
                onChange={() => setBranchMode("new")} className="accent-primary mt-1" />
              <div className="flex-1">
                <span className="text-sm text-foreground">Create a new branch and commit</span>
                {branchMode === "new" && (
                  <div className="mt-2 space-y-2">
                    <input type="text" value={newBranchName} onChange={(e) => setNewBranchName(e.target.value)}
                      placeholder="patch-1"
                      className="w-full px-3 py-1.5 bg-background border border-border rounded text-foreground text-xs font-mono focus:border-primary/50 focus:outline-none" />
                    <label className="flex items-center gap-2">
                      <input type="checkbox" checked={openPR} onChange={(e) => setOpenPR(e.target.checked)} className="accent-chart-5" />
                      <span className="text-xs text-muted-foreground">Open a pull request</span>
                    </label>
                  </div>
                )}
              </div>
            </label>
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-border">
          <button onClick={onClose}
            className="px-4 py-1.5 text-sm text-muted-foreground hover:text-foreground border border-border rounded-md">Cancel</button>
          <button onClick={handleSubmit} disabled={!message.trim() || committing}
            className="flex items-center gap-2 px-4 py-1.5 text-sm font-medium bg-chart-5/15 border border-chart-5/30 text-chart-5 rounded-md hover:bg-chart-5/25 disabled:opacity-50">
            {committing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <GitCommit className="w-3.5 h-3.5" />}
            Commit changes
          </button>
        </div>
      </div>
    </div>
  );
}
