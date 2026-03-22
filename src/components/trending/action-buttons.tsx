"use client";

import { useState, useEffect, useCallback } from "react";
import { Star, GitFork, Check, Plus } from "lucide-react";
import Link from "next/link";
import { useToast } from "@/components/ui/toast";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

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

  // Sync from props when status loading completes
  useEffect(() => {
    if (!statusLoading) {
      setStarred(initialStarred);
      setStarCount(initialStarCount);
    }
  }, [statusLoading, initialStarred, initialStarCount]);

  useEffect(() => {
    if (!statusLoading) {
      setForked(initialForked);
    }
  }, [statusLoading, initialForked]);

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
        body: JSON.stringify({ fullName }),
      });

      if (!res.ok) {
        const data = await res.json();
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
        body: JSON.stringify({ fullName }),
      });

      if (res.ok) {
        setForked(true);
        setShowForkConfirm(false);
        showToast({
          type: "success",
          message: `Successfully forked ${fullName} to your account.`,
        });
      } else {
        const data = await res.json();
        if (data.rateLimitReset) {
          onRateLimitHit(data.rateLimitReset);
        } else if (data.reauth) {
          showToast({
            type: "warning",
            message: "Additional permissions required to fork.",
            action: { label: "Re-authorize", href: "/api/auth/signin/github" },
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
    starClasses = `${buttonBase} bg-[#22223a] text-[#8888aa] border-gray-700/50 cursor-not-allowed`;
  } else if (statusLoading) {
    starClasses = `${buttonBase} bg-[#f0c000]/10 text-[#f0c000] border-[#f0c000]/20 cursor-default pointer-events-none`;
  } else if (starred) {
    starClasses = `${buttonBase} bg-[#f0c000]/20 text-[#f0c000] border-[#f0c000]/50 shadow-[0_0_12px_rgba(240,192,0,0.4)] hover:bg-[#f0c000]/15 hover:border-[#f0c000]/30 hover:shadow-none`;
  } else {
    starClasses = `${buttonBase} bg-[#f0c000]/10 text-[#f0c000] border-[#f0c000]/20 hover:bg-[#f0c000]/20 hover:border-[#f0c000]/40 hover:shadow-[0_0_12px_rgba(240,192,0,0.3)]`;
  }

  // Fork button classes
  let forkClasses: string;
  if (rateLimited) {
    forkClasses = `${buttonBase} bg-[#22223a] text-[#8888aa] border-gray-700/50 cursor-not-allowed`;
  } else if (statusLoading) {
    forkClasses = `${buttonBase} bg-[#00f0ff]/10 text-[#00f0ff] border-[#00f0ff]/20 cursor-default pointer-events-none`;
  } else if (forked) {
    forkClasses = `${buttonBase} bg-[#00f0ff]/20 text-[#00f0ff] border-[#00f0ff]/50 shadow-[0_0_12px_rgba(0,240,255,0.4)] cursor-default pointer-events-none`;
  } else {
    forkClasses = `${buttonBase} bg-[#00f0ff]/10 text-[#00f0ff] border-[#00f0ff]/20 hover:bg-[#00f0ff]/20 hover:border-[#00f0ff]/40 hover:shadow-[0_0_12px_rgba(0,240,255,0.3)]`;
  }

  return (
    <>
      <div className="flex items-center gap-2 px-5 py-3 border-t border-gray-700/30">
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
          className={`${buttonBase} ml-auto bg-transparent text-[#8888aa] border border-[#8888aa]/30 hover:bg-[#8888aa]/10 hover:text-[#e0e0ff] hover:border-[#8888aa]/50`}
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
