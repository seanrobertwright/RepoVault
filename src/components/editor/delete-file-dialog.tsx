"use client";
import { useState, useId } from "react";
import { useRouter } from "@/shell/navigation";
import { X, Loader2, Trash2, AlertTriangle } from "lucide-react";
import { useDeleteFile } from "@/hooks/use-file-editor";
import { codeHref } from "@/lib/repo-code-address";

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

  const formId = useId();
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
          ? codeHref("tree", { owner, repo, branch, path: parentPath })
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
      <div role="presentation" className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-[440px] bg-secondary border border-border rounded-xl overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-destructive" />
            <h3 className="text-sm font-semibold text-foreground">Delete file</h3>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-5 py-4 space-y-4">
          <p className="text-sm text-muted-foreground">
            Are you sure you want to delete{" "}
            <code className="px-1.5 py-0.5 bg-destructive/10 text-destructive rounded text-xs font-mono">{filePath}</code>
            ? This action cannot be undone.
          </p>
          <div>
            <label htmlFor={`${formId}-message`} className="block text-[11px] text-muted-foreground uppercase tracking-wider mb-1">Commit message</label>
            <input id={`${formId}-message`} type="text" value={message} onChange={(e) => setMessage(e.target.value)}
              className="w-full px-3 py-2 bg-card border border-border rounded-md text-foreground text-sm focus:border-primary/50 focus:outline-none" required />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-border">
          <button onClick={onClose} className="px-4 py-1.5 text-sm text-muted-foreground hover:text-foreground border border-border rounded-md">Cancel</button>
          <button onClick={handleDelete} disabled={!message.trim() || deleting}
            className="flex items-center gap-2 px-4 py-1.5 text-sm font-medium bg-destructive/15 border border-destructive/30 text-destructive rounded-md hover:bg-destructive/25 disabled:opacity-50">
            {deleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
            Delete file
          </button>
        </div>
      </div>
    </div>
  );
}
