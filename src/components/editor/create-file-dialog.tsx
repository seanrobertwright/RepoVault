"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { X, Loader2, FilePlus } from "lucide-react";
import { useCommitFile, useCreateBranch } from "@/hooks/use-file-editor";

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
        owner, repo,
        path: filePath.trim(),
        content: base64Content,
        message: commitMessage,
        branch: targetBranch,
      });

      onClose();
      router.push(`/${owner}/${repo}/blob/${targetBranch}/${filePath.trim()}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create file");
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-[480px] bg-[#12121f] border border-[#2a2a3a] rounded-xl overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#2a2a3a]">
          <h3 className="text-sm font-semibold text-[#e0e0ff]">Create new file</h3>
          <button onClick={onClose} className="text-[#8888aa] hover:text-[#e0e0ff]">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-5 py-4 space-y-4">
          <div>
            <label className="block text-[11px] text-[#8888aa] uppercase tracking-wider mb-1">File path</label>
            <input type="text" value={filePath} onChange={(e) => setFilePath(e.target.value)}
              placeholder="src/lib/new-file.ts"
              className="w-full px-3 py-2 bg-[#16162a] border border-[#2a2a3a] rounded-md text-[#e0e0ff] text-sm font-mono focus:border-[#00f0ff]/50 focus:outline-none"
              autoFocus />
          </div>
          <div>
            <label className="block text-[11px] text-[#8888aa] uppercase tracking-wider mb-1">Commit message (optional)</label>
            <input type="text" value={message} onChange={(e) => setMessage(e.target.value)}
              placeholder={defaultMessage}
              className="w-full px-3 py-2 bg-[#16162a] border border-[#2a2a3a] rounded-md text-[#e0e0ff] text-sm focus:border-[#00f0ff]/50 focus:outline-none" />
          </div>
          <div className="space-y-2">
            <label onClick={() => setBranchMode("current")}
              className={`flex items-center gap-3 p-3 rounded-lg cursor-pointer border ${
                branchMode === "current" ? "border-[#00f0ff]/30 bg-[#00f0ff]/5" : "border-[#2a2a3a] bg-[#16162a]"
              }`}>
              <input type="radio" name="create-branch" checked={branchMode === "current"}
                onChange={() => setBranchMode("current")} className="accent-[#00f0ff]" />
              <span className="text-sm text-[#e0e0ff]">
                Create on <code className="px-1.5 py-0.5 bg-[#00f0ff]/10 text-[#00f0ff] rounded text-xs font-mono">{branch}</code>
              </span>
            </label>
            <label onClick={() => setBranchMode("new")}
              className={`flex items-start gap-3 p-3 rounded-lg cursor-pointer border ${
                branchMode === "new" ? "border-[#00f0ff]/30 bg-[#00f0ff]/5" : "border-[#2a2a3a] bg-[#16162a]"
              }`}>
              <input type="radio" name="create-branch" checked={branchMode === "new"}
                onChange={() => setBranchMode("new")} className="accent-[#00f0ff] mt-1" />
              <div className="flex-1">
                <span className="text-sm text-[#e0e0ff]">Create on a new branch</span>
                {branchMode === "new" && (
                  <input type="text" value={newBranchName} onChange={(e) => setNewBranchName(e.target.value)}
                    placeholder="patch-1"
                    className="mt-2 w-full px-3 py-1.5 bg-[#0a0a14] border border-[#2a2a3a] rounded text-[#e0e0ff] text-xs font-mono focus:border-[#00f0ff]/50 focus:outline-none" />
                )}
              </div>
            </label>
          </div>
          {error && <p className="text-sm text-[#ff2d95]">{error}</p>}
        </div>
        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-[#2a2a3a]">
          <button onClick={onClose} className="px-4 py-1.5 text-sm text-[#8888aa] hover:text-[#e0e0ff] border border-[#2a2a3a] rounded-md">Cancel</button>
          <button onClick={handleSubmit} disabled={!filePath.trim() || committing}
            className="flex items-center gap-2 px-4 py-1.5 text-sm font-medium bg-[#39ff14]/15 border border-[#39ff14]/30 text-[#39ff14] rounded-md hover:bg-[#39ff14]/25 disabled:opacity-50">
            {committing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FilePlus className="w-3.5 h-3.5" />}
            Create file
          </button>
        </div>
      </div>
    </div>
  );
}
