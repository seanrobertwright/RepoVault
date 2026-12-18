"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { RefreshCw, Check, AlertTriangle } from "lucide-react";
import type { ErrorBody, ForkSync } from "@/generated/api-types";
import { repoDetailsQuery } from "@/hooks/use-repo-details";

interface SyncForkButtonProps {
  owner: string;
  repo: string;
  branch?: string;
  behindBy: number;
  parentFullName: string;
}

export function SyncForkButton({
  owner,
  repo,
  branch,
  behindBy,
  parentFullName,
}: SyncForkButtonProps) {
  const [status, setStatus] = useState<
    "idle" | "syncing" | "success" | "error" | "up-to-date"
  >("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const queryClient = useQueryClient();

  // The repo's header asks for its details again on the next visit. Asking now would
  // remove this button before the user sees the result.
  const expireDetails = () =>
    queryClient.invalidateQueries({
      queryKey: repoDetailsQuery(owner, repo).queryKey,
      refetchType: "none",
    });

  async function handleSync() {
    setStatus("syncing");
    setErrorMsg("");

    try {
      const res = await fetch("/api/github/sync-fork", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ owner, repo, ...(branch ? { branch } : {}) } satisfies ForkSync),
      });

      if (res.status === 422) {
        setStatus("up-to-date");
        void expireDetails();
        return;
      }

      if (!res.ok) {
        const data: Partial<ErrorBody> = await res.json();
        setErrorMsg(data.error || "Sync failed");
        setStatus("error");
        return;
      }

      setStatus("success");
      void expireDetails();
    } catch {
      setErrorMsg("Network error");
      setStatus("error");
    }
  }

  return (
    <div className="flex items-center gap-3">
      <span className="text-xs text-muted-foreground">
        {behindBy} commit{behindBy !== 1 ? "s" : ""} behind{" "}
        <span className="text-foreground">{parentFullName}</span>
      </span>
      <button
        onClick={handleSync}
        disabled={status === "syncing" || status === "success"}
        className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md
          bg-primary/10 border border-primary/20 text-primary
          hover:bg-primary/20 transition-colors
          disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {status === "syncing" && (
          <RefreshCw className="w-3 h-3 animate-spin" />
        )}
        {status === "success" && <Check className="w-3 h-3" />}
        {status === "error" && <AlertTriangle className="w-3 h-3" />}
        {status === "up-to-date" && <Check className="w-3 h-3" />}
        {status === "idle" && <RefreshCw className="w-3 h-3" />}
        {status === "idle" && "Sync Fork"}
        {status === "syncing" && "Syncing…"}
        {status === "success" && "Synced!"}
        {status === "error" && "Failed"}
        {status === "up-to-date" && "Up to date"}
      </button>
      {status === "error" && errorMsg && (
        <span className="text-xs text-destructive">{errorMsg}</span>
      )}
    </div>
  );
}
