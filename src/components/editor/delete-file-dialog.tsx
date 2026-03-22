"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { X, Loader2, Trash2, AlertTriangle } from "lucide-react";
import { useDeleteFile } from "@/hooks/use-file-editor";

interface DeleteFileDialogProps {
  owner: string;
  repo: string;
  branch: string;
  filePath: string;
  fileName: string;
  sha: string;
  onClose: () => void;
}

export function DeleteFileDialog({
  owner, repo, branch, filePath, fileName, sha, onClose,
}: DeleteFileDialogProps) {
  const router = useRouter();
  const deleteFile = useDeleteFile();

  const [message, setMessage] = useState(`Delete ${fileName}`);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const handleDelete = async () => {
    if (!message.trim()) return;

    setError(null);
    setDeleting(true);

    try {
      await deleteFile.mutateAsync({
        owner, repo, path: filePath, sha, message: message.trim(), branch,
      });

      onClose();
      const parentPath = filePath.includes("/")
        ? filePath.substring(0, filePath.lastIndexOf("/"))
        : "";
      router.push(
        parentPath
          ? `/${owner}/${repo}/tree/${branch}/${parentPath}`
          : `/${owner}/${repo}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete file");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-[440px] bg-[#12121f] border border-[#2a2a3a] rounded-xl overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#2a2a3a]">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-[#ff2d95]" />
            <h3 className="text-sm font-semibold text-[#e0e0ff]">Delete file</h3>
          </div>
          <button onClick={onClose} className="text-[#8888aa] hover:text-[#e0e0ff]">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-5 py-4 space-y-4">
          <p className="text-sm text-[#8888aa]">
            Are you sure you want to delete{" "}
            <code className="px-1.5 py-0.5 bg-[#ff2d95]/10 text-[#ff2d95] rounded text-xs font-mono">{filePath}</code>
            ? This action cannot be undone.
          </p>
          <div>
            <label className="block text-[11px] text-[#8888aa] uppercase tracking-wider mb-1">Commit message</label>
            <input type="text" value={message} onChange={(e) => setMessage(e.target.value)}
              className="w-full px-3 py-2 bg-[#16162a] border border-[#2a2a3a] rounded-md text-[#e0e0ff] text-sm focus:border-[#00f0ff]/50 focus:outline-none" required />
          </div>
          {error && <p className="text-sm text-[#ff2d95]">{error}</p>}
        </div>
        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-[#2a2a3a]">
          <button onClick={onClose} className="px-4 py-1.5 text-sm text-[#8888aa] hover:text-[#e0e0ff] border border-[#2a2a3a] rounded-md">Cancel</button>
          <button onClick={handleDelete} disabled={!message.trim() || deleting}
            className="flex items-center gap-2 px-4 py-1.5 text-sm font-medium bg-[#ff2d95]/15 border border-[#ff2d95]/30 text-[#ff2d95] rounded-md hover:bg-[#ff2d95]/25 disabled:opacity-50">
            {deleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
            Delete file
          </button>
        </div>
      </div>
    </div>
  );
}
