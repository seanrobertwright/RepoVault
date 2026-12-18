"use client";
import { useState, useId } from "react";
import { useRouter } from "@/shell/navigation";
import { X, Loader2, FilePlus } from "lucide-react";
import { useCommitFile, useCreateBranch } from "@/hooks/use-file-editor";
import { codeHref } from "@/lib/repo-code-address";
import type { BranchList } from "@/generated/api-types";
import { branchesOf } from "@/hooks/use-pr";
import { focusOnMount } from "@/lib/a11y";

interface CreateFileDialogProps {
  owner: string;
  repo: string;
  branch: string;
  currentPath?: string;
  onClose: () => void;
}

export function CreateFileDialog({
  owner, repo, branch, currentPath = "", onClose,
}: CreateFileDialogProps) {
  const router = useRouter();
  const commitFile = useCommitFile();
  const createBranch = useCreateBranch();

  const formId = useId();
  const [filePath, setFilePath] = useState(currentPath ? `${currentPath}/` : "");
  const [message, setMessage] = useState("");
  const [branchMode, setBranchMode] = useState<"current" | "new">("current");
  const [newBranchName, setNewBranchName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [committing, setCommitting] = useState(false);

  const fileName = filePath.split("/").pop() || "";
  const defaultMessage = fileName ? `Create ${fileName}` : "Create new file";

  const handleSubmit = async () => {
    if (!filePath.trim()) {
      setError("File path is required");
      return;
    }

    setError(null);
    setCommitting(true);

    const commitMessage = message.trim() || defaultMessage;
    const base64Content = btoa("");

    try {
      let targetBranch = branch;

      if (branchMode === "new") {
        if (!newBranchName.trim()) {
          setError("Branch name is required");
          setCommitting(false);
          return;
        }

        const branchRes = await fetch(`/api/github/branches?owner=${owner}&repo=${repo}`);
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
        owner, repo,
        path: filePath.trim(),
        content: base64Content,
        message: commitMessage,
        branch: targetBranch,
      });

      onClose();
      router.push(codeHref("blob", { owner, repo, branch: targetBranch, path: filePath.trim() }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create file");
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div role="presentation" className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-[480px] bg-secondary border border-border rounded-xl overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <h3 className="text-sm font-semibold text-foreground">Create new file</h3>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-5 py-4 space-y-4">
          <div>
            <label htmlFor={`${formId}-path`} className="block text-[11px] text-muted-foreground uppercase tracking-wider mb-1">File path</label>
            <input id={`${formId}-path`} type="text" value={filePath} onChange={(e) => setFilePath(e.target.value)}
              placeholder="src/lib/new-file.ts"
              className="w-full px-3 py-2 bg-card border border-border rounded-md text-foreground text-sm font-mono focus:border-primary/50 focus:outline-none"
              ref={focusOnMount} />
          </div>
          <div>
            <label htmlFor={`${formId}-message`} className="block text-[11px] text-muted-foreground uppercase tracking-wider mb-1">Commit message (optional)</label>
            <input id={`${formId}-message`} type="text" value={message} onChange={(e) => setMessage(e.target.value)}
              placeholder={defaultMessage}
              className="w-full px-3 py-2 bg-card border border-border rounded-md text-foreground text-sm focus:border-primary/50 focus:outline-none" />
          </div>
          <div className="space-y-2">
            <label
              className={`flex items-center gap-3 p-3 rounded-lg cursor-pointer border ${
                branchMode === "current" ? "border-primary/30 bg-primary/5" : "border-border bg-card"
              }`}>
              <input type="radio" name="create-branch" checked={branchMode === "current"}
                onChange={() => setBranchMode("current")} className="accent-primary" />
              <span className="text-sm text-foreground">
                Create on <code className="px-1.5 py-0.5 bg-primary/10 text-primary rounded text-xs font-mono">{branch}</code>
              </span>
            </label>
            <label
              className={`flex items-start gap-3 p-3 rounded-lg cursor-pointer border ${
                branchMode === "new" ? "border-primary/30 bg-primary/5" : "border-border bg-card"
              }`}>
              <input type="radio" name="create-branch" checked={branchMode === "new"}
                onChange={() => setBranchMode("new")} className="accent-primary mt-1" />
              <div className="flex-1">
                <span className="text-sm text-foreground">Create on a new branch</span>
                {branchMode === "new" && (
                  <input type="text" value={newBranchName} onChange={(e) => setNewBranchName(e.target.value)}
                    placeholder="patch-1"
                    className="mt-2 w-full px-3 py-1.5 bg-background border border-border rounded text-foreground text-xs font-mono focus:border-primary/50 focus:outline-none" />
                )}
              </div>
            </label>
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-border">
          <button onClick={onClose} className="px-4 py-1.5 text-sm text-muted-foreground hover:text-foreground border border-border rounded-md">Cancel</button>
          <button onClick={handleSubmit} disabled={!filePath.trim() || committing}
            className="flex items-center gap-2 px-4 py-1.5 text-sm font-medium bg-chart-5/15 border border-chart-5/30 text-chart-5 rounded-md hover:bg-chart-5/25 disabled:opacity-50">
            {committing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FilePlus className="w-3.5 h-3.5" />}
            Create file
          </button>
        </div>
      </div>
    </div>
  );
}
