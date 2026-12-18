"use client";

import { useState } from "react";
import { AlertTriangle, Archive, Trash2, Loader2 } from "lucide-react";
import type { ErrorBody, RepoSettingsChange } from "@/generated/api-types";

interface DangerZoneSettingsProps {
  owner: string;
  name: string;
  isArchived?: boolean;
  onRepoDeleted?: () => void;
}

export function DangerZoneSettings({
  owner,
  name,
  isArchived,
  onRepoDeleted,
}: DangerZoneSettingsProps) {
  const [archiving, setArchiving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState("");
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [archived, setArchived] = useState(isArchived ?? false);

  const handleArchive = async () => {
    setArchiving(true);
    setError(null);
    try {
      const res = await fetch("/api/github/repos/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ owner, repo: name, archived: !archived } satisfies RepoSettingsChange),
      });
      if (!res.ok) {
        const data: Partial<ErrorBody> = await res.json().catch(() => ({}));
        setError(data.error || `Error ${res.status}`);
        return;
      }
      setArchived(!archived);
    } catch {
      setError("Failed to update archive status");
    } finally {
      setArchiving(false);
    }
  };

  const handleDelete = async () => {
    if (confirmDelete !== `${owner}/${name}`) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/github/repos/settings?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(name)}`,
        { method: "DELETE", credentials: "include" }
      );
      if (!res.ok) {
        const data: Partial<ErrorBody> = await res.json().catch(() => ({}));
        setError(data.error || `Error ${res.status}`);
        return;
      }
      onRepoDeleted?.();
    } catch {
      setError("Failed to delete repository");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2 mb-1">
        <AlertTriangle className="w-4 h-4 text-destructive" />
        <span className="text-sm font-bold text-destructive">Danger Zone</span>
      </div>

      {error && (
        <div className="bg-destructive/10 border border-destructive/30 rounded-lg p-2 text-xs text-destructive">
          {error}
        </div>
      )}

      {/* Archive */}
      <div className="flex items-center justify-between px-3 py-3 rounded-lg border border-destructive/20 bg-destructive/5">
        <div className="flex-1">
          <p className="text-sm text-foreground font-medium">
            {archived ? "Unarchive" : "Archive"} this repository
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {archived
              ? "Unarchive to allow pushes and changes again."
              : "Mark as read-only. No pushes, issues, or PRs."}
          </p>
        </div>
        <button
          onClick={handleArchive}
          disabled={archiving}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-destructive/30 text-sm text-destructive hover:bg-destructive/10 disabled:opacity-50 transition-colors"
        >
          {archiving ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Archive className="w-3.5 h-3.5" />
          )}
          {archived ? "Unarchive" : "Archive"}
        </button>
      </div>

      {/* Delete */}
      <div className="flex flex-col gap-2 px-3 py-3 rounded-lg border border-destructive/30 bg-destructive/5">
        <div className="flex items-center justify-between">
          <div className="flex-1">
            <p className="text-sm text-foreground font-medium">
              Delete this repository
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              This action is irreversible. All data will be permanently deleted.
            </p>
          </div>
          {!showDeleteConfirm && (
            <button
              onClick={() => setShowDeleteConfirm(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-destructive text-destructive-foreground text-sm hover:bg-destructive/90 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
          )}
        </div>

        {showDeleteConfirm && (
          <div className="flex flex-col gap-2 mt-1 p-3 rounded-lg bg-destructive/10 border border-destructive/30">
            <p className="text-xs text-destructive font-medium">
              Type <strong>{owner}/{name}</strong> to confirm:
            </p>
            <input
              type="text"
              value={confirmDelete}
              onChange={(e) => setConfirmDelete(e.target.value)}
              placeholder={`${owner}/${name}`}
              className="px-3 py-2 rounded-lg bg-card/50 border border-destructive/30 text-sm text-foreground focus:outline-none focus:border-destructive/60"
            />
            <div className="flex gap-2">
              <button
                onClick={handleDelete}
                disabled={
                  deleting || confirmDelete !== `${owner}/${name}`
                }
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-destructive text-destructive-foreground text-sm font-medium hover:bg-destructive/90 disabled:opacity-50 transition-colors"
              >
                {deleting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                {deleting ? "Deleting..." : "I understand, delete this repository"}
              </button>
              <button
                onClick={() => {
                  setShowDeleteConfirm(false);
                  setConfirmDelete("");
                }}
                className="px-3 py-2 rounded-lg border border-destructive/20 text-sm text-muted-foreground hover:bg-card/50 transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
