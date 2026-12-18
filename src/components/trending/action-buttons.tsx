"use client";

import { useState, useCallback } from "react";
import { Star, GitFork, Check, Plus } from "lucide-react";
import { Link } from "@/shell/link";
import { useToast } from "@/components/ui/toast";
import { signInAddress } from "@/shell/session";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { GitHubRepoName, PermissionNeeded, RateLimited } from "@/generated/api-types";

interface TrendingActionButtonsProps {
  fullName: string;
  initialStarCount: number;
  initialForkCount: number;
  initialStarred: boolean;
  initialForked: boolean;
  statusLoading: boolean;
  rateLimited: boolean;
  onRateLimitHit: (resetTimestamp: number) => void;
}

export function TrendingActionButtons({
  fullName,
  initialStarCount,
  initialForkCount,
  initialStarred,
  initialForked,
  statusLoading,
  rateLimited,
  onRateLimitHit,
}: TrendingActionButtonsProps) {
  const { showToast } = useToast();

  // Star state
  const [starred, setStarred] = useState(initialStarred);
  const [starCount, setStarCount] = useState(initialStarCount);
  const [starLoading, setStarLoading] = useState(false);

  // Fork state
  const [forked, setForked] = useState(initialForked);
  const [forkLoading, setForkLoading] = useState(false);
  const [showForkConfirm, setShowForkConfirm] = useState(false);

  // Take the status from props again when it changes or finishes loading. Until
  // then, what the user did here stays.
  const [seen, setSeen] = useState({ statusLoading, initialStarred, initialStarCount, initialForked });
  if (
    seen.statusLoading !== statusLoading ||
    seen.initialStarred !== initialStarred ||
    seen.initialStarCount !== initialStarCount ||
    seen.initialForked !== initialForked
  ) {
    setSeen({ statusLoading, initialStarred, initialStarCount, initialForked });
    if (!statusLoading) {
      setStarred(initialStarred);
      setStarCount(initialStarCount);
      setForked(initialForked);
    }
  }

  const handleStarToggle = useCallback(async () => {
    if (starLoading || rateLimited || statusLoading) return;

    const wasStarred = starred;
    const prevCount = starCount;

    // Optimistic update
    setStarred(!wasStarred);
    setStarCount(wasStarred ? prevCount - 1 : prevCount + 1);
    setStarLoading(true);

    try {
      const res = await fetch("/api/github/star", {
        method: wasStarred ? "DELETE" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName } satisfies GitHubRepoName),
      });

      if (!res.ok) {
        const data: Partial<RateLimited> = await res.json();
        if (data.rateLimitReset) {
          onRateLimitHit(data.rateLimitReset);
        }
        // Revert optimistic update
        setStarred(wasStarred);
        setStarCount(prevCount);
        showToast({
          type: "error",
          message: wasStarred
            ? "Failed to unstar repository. Please try again."
            : "Failed to star repository. Please try again.",
        });
      } else {
        showToast({
          type: "success",
          message: wasStarred ? "Repository unstarred." : "Repository starred.",
        });
      }
    } catch {
      // Revert on network error
      setStarred(wasStarred);
      setStarCount(prevCount);
      showToast({
        type: "error",
        message: wasStarred
          ? "Failed to unstar repository. Please try again."
          : "Failed to star repository. Please try again.",
      });
    } finally {
      setStarLoading(false);
    }
  }, [starred, starCount, starLoading, rateLimited, statusLoading, fullName, onRateLimitHit, showToast]);

  const handleForkConfirm = useCallback(async () => {
    setForkLoading(true);

    try {
      const res = await fetch("/api/github/fork", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName } satisfies GitHubRepoName),
      });

      if (res.ok) {
        setForked(true);
        setShowForkConfirm(false);
        showToast({
          type: "success",
          message: `Successfully forked ${fullName} to your account.`,
        });
      } else {
        const data: Partial<RateLimited & PermissionNeeded> = await res.json();
        if (data.rateLimitReset) {
          onRateLimitHit(data.rateLimitReset);
        } else if (data.reauth) {
          showToast({
            type: "warning",
            message: "Additional permissions required to fork.",
            action: { label: "Re-authorize", href: signInAddress() },
          });
        } else {
          showToast({
            type: "error",
            message: "Failed to fork repository. Please try again.",
          });
        }
        setShowForkConfirm(false);
      }
    } catch {
      showToast({
        type: "error",
        message: "Failed to fork repository. Please try again.",
      });
      setShowForkConfirm(false);
    } finally {
      setForkLoading(false);
    }
  }, [fullName, onRateLimitHit, showToast]);

  const handleForkCancel = useCallback(() => {
    setShowForkConfirm(false);
  }, []);

  // Button base classes
  const buttonBase =
    "px-4 py-2 text-sm rounded-lg border transition-all duration-200 flex items-center gap-1.5";

  // Star button classes
  let starClasses: string;
  if (rateLimited) {
    starClasses = `${buttonBase} bg-accent text-muted-foreground border-gray-700/50 cursor-not-allowed`;
  } else if (statusLoading) {
    starClasses = `${buttonBase} bg-chart-4/10 text-chart-4 border-chart-4/20 cursor-default pointer-events-none`;
  } else if (starred) {
    starClasses = `${buttonBase} bg-chart-4/20 text-chart-4 border-chart-4/50 shadow-[0_0_12px_rgba(240,192,0,0.4)] hover:bg-chart-4/15 hover:border-chart-4/30 hover:shadow-none`;
  } else {
    starClasses = `${buttonBase} bg-chart-4/10 text-chart-4 border-chart-4/20 hover:bg-chart-4/20 hover:border-chart-4/40 hover:shadow-[0_0_12px_rgba(240,192,0,0.3)]`;
  }

  // Fork button classes
  let forkClasses: string;
  if (rateLimited) {
    forkClasses = `${buttonBase} bg-accent text-muted-foreground border-gray-700/50 cursor-not-allowed`;
  } else if (statusLoading) {
    forkClasses = `${buttonBase} bg-primary/10 text-primary border-primary/20 cursor-default pointer-events-none`;
  } else if (forked) {
    forkClasses = `${buttonBase} bg-primary/20 text-primary border-primary/50 shadow-[var(--glow-muted)] cursor-default pointer-events-none`;
  } else {
    forkClasses = `${buttonBase} bg-primary/10 text-primary border-primary/20 hover:bg-primary/20 hover:border-primary/40 hover:shadow-[var(--glow-muted)]`;
  }

  return (
    <>
      <div className="flex items-center gap-2">
        {/* Star button */}
        <button
          onClick={handleStarToggle}
          disabled={rateLimited}
          className={starClasses}
        >
          <Star
            size={16}
            fill={starred ? "currentColor" : "none"}
            className={statusLoading || starLoading ? "opacity-50" : ""}
          />
          {starred ? "Starred" : "Star"} {starCount.toLocaleString()}
        </button>

        {/* Fork button */}
        <button
          onClick={() => !forked && !rateLimited && !statusLoading && setShowForkConfirm(true)}
          disabled={rateLimited || forked}
          className={forkClasses}
        >
          {forked ? (
            <Check size={16} />
          ) : (
            <GitFork
              size={16}
              className={statusLoading ? "opacity-50" : ""}
            />
          )}
          {forked ? "Forked" : `Fork ${initialForkCount.toLocaleString()}`}
        </button>

        {/* Compare button */}
        <Link
          href={"/compare?add=" + encodeURIComponent(fullName)}
          className={`${buttonBase} ml-auto bg-transparent text-muted-foreground border border-muted-foreground/30 hover:bg-muted-foreground/10 hover:text-foreground hover:border-muted-foreground/50`}
        >
          <Plus size={16} />
          Add to Compare
        </Link>
      </div>

      <ConfirmDialog
        open={showForkConfirm}
        onConfirm={handleForkConfirm}
        onCancel={handleForkCancel}
        title="Fork this repository?"
        description={`This will create a fork of ${fullName} in your GitHub account.`}
        confirmLabel="Fork Repository"
        cancelLabel="Never Mind"
        confirmLoading={forkLoading}
        confirmLoadingLabel="Forking..."
        variant="cyan"
      />
    </>
  );
}
