"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { X, Loader2, GitCommit } from "lucide-react";
import { useCommitFile, useCreateBranch } from "@/hooks/use-file-editor";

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
        const branchData = await branchRes.json();
        const currentBranchData = branchData.branches?.find(
          (b: { name: string }) => b.name === branch
        );

        if (!currentBranchData) {
          setError("Could not find current branch");
          setCommitting(false);
          return;
        }

        await createBranch.mutateAsync({
          owner, repo,
          branch: newBranchName.trim(),
          sha: currentBranchData.commit?.sha || currentBranchData.sha,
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
        router.push(`/${owner}/${repo}/blob/${targetBranch}/${filePath}`);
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
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />

      <div className="relative w-[500px] bg-[#12121f] border border-[#2a2a3a] rounded-xl overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#2a2a3a]">
          <div>
            <h3 className="text-sm font-semibold text-[#e0e0ff]">Commit changes</h3>
            <p className="text-xs text-[#8888aa] mt-0.5">{filePath}</p>
          </div>
          <button onClick={onClose} className="text-[#8888aa] hover:text-[#e0e0ff]">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 py-4 space-y-4">
          <div>
            <label className="block text-[11px] text-[#8888aa] uppercase tracking-wider mb-1">Commit message</label>
            <input type="text" value={message} onChange={(e) => setMessage(e.target.value)}
              className="w-full px-3 py-2 bg-[#16162a] border border-[#2a2a3a] rounded-md text-[#e0e0ff] text-sm focus:border-[#00f0ff]/50 focus:outline-none" required />
          </div>

          <div>
            <label className="block text-[11px] text-[#8888aa] uppercase tracking-wider mb-1">Extended description (optional)</label>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)}
              placeholder="Add an optional extended description..." rows={3}
              className="w-full px-3 py-2 bg-[#16162a] border border-[#2a2a3a] rounded-md text-[#e0e0ff] text-sm placeholder-[#8888aa]/50 focus:border-[#00f0ff]/50 focus:outline-none resize-y" />
          </div>

          <div className="space-y-2">
            <label onClick={() => setBranchMode("current")}
              className={`flex items-center gap-3 p-3 rounded-lg cursor-pointer border ${
                branchMode === "current" ? "border-[#00f0ff]/30 bg-[#00f0ff]/5" : "border-[#2a2a3a] bg-[#16162a]"
              }`}>
              <input type="radio" name="branch-mode" checked={branchMode === "current"}
                onChange={() => setBranchMode("current")} className="accent-[#00f0ff]" />
              <span className="text-sm text-[#e0e0ff]">
                Commit directly to <code className="px-1.5 py-0.5 bg-[#00f0ff]/10 text-[#00f0ff] rounded text-xs font-mono">{branch}</code>
              </span>
            </label>

            <label onClick={() => setBranchMode("new")}
              className={`flex items-start gap-3 p-3 rounded-lg cursor-pointer border ${
                branchMode === "new" ? "border-[#00f0ff]/30 bg-[#00f0ff]/5" : "border-[#2a2a3a] bg-[#16162a]"
              }`}>
              <input type="radio" name="branch-mode" checked={branchMode === "new"}
                onChange={() => setBranchMode("new")} className="accent-[#00f0ff] mt-1" />
              <div className="flex-1">
                <span className="text-sm text-[#e0e0ff]">Create a new branch and commit</span>
                {branchMode === "new" && (
                  <div className="mt-2 space-y-2">
                    <input type="text" value={newBranchName} onChange={(e) => setNewBranchName(e.target.value)}
                      placeholder="patch-1"
                      className="w-full px-3 py-1.5 bg-[#0a0a14] border border-[#2a2a3a] rounded text-[#e0e0ff] text-xs font-mono focus:border-[#00f0ff]/50 focus:outline-none" />
                    <label className="flex items-center gap-2">
                      <input type="checkbox" checked={openPR} onChange={(e) => setOpenPR(e.target.checked)} className="accent-[#39ff14]" />
                      <span className="text-xs text-[#8888aa]">Open a pull request</span>
                    </label>
                  </div>
                )}
              </div>
            </label>
          </div>

          {error && <p className="text-sm text-[#ff2d95]">{error}</p>}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-[#2a2a3a]">
          <button onClick={onClose}
            className="px-4 py-1.5 text-sm text-[#8888aa] hover:text-[#e0e0ff] border border-[#2a2a3a] rounded-md">Cancel</button>
          <button onClick={handleSubmit} disabled={!message.trim() || committing}
            className="flex items-center gap-2 px-4 py-1.5 text-sm font-medium bg-[#39ff14]/15 border border-[#39ff14]/30 text-[#39ff14] rounded-md hover:bg-[#39ff14]/25 disabled:opacity-50">
            {committing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <GitCommit className="w-3.5 h-3.5" />}
            Commit changes
          </button>
        </div>
      </div>
    </div>
  );
}
