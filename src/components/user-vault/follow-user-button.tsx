"use client";

import { Check, UserPlus, Loader2 } from "lucide-react";
import {
  useFollowedUsers,
  useFollowUser,
  useUnfollowUser,
} from "@/hooks/use-user-vault";

interface FollowUserButtonProps {
  login: string;
}

export function FollowUserButton({ login }: FollowUserButtonProps) {
  const { data } = useFollowedUsers();
  const followUser = useFollowUser();
  const unfollowUser = useUnfollowUser();

  const isFollowing = data?.users?.some((u) => u.login === login) ?? false;
  const isPending = followUser.isPending || unfollowUser.isPending;

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (isPending) return;
    if (isFollowing) {
      unfollowUser.mutate(login);
    } else {
      followUser.mutate(login);
    }
  };

  return (
    <button
      onClick={handleClick}
      disabled={isPending}
      className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded-md border transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
        isFollowing
          ? "bg-primary/10 border-primary/20 text-primary hover:bg-primary/15"
          : "bg-card border-border text-muted-foreground hover:text-primary hover:border-primary/30 hover:bg-primary/5"
      }`}
    >
      {isPending ? (
        <Loader2 className="w-3 h-3 animate-spin" />
      ) : isFollowing ? (
        <Check className="w-3 h-3" />
      ) : (
        <UserPlus className="w-3 h-3" />
      )}
      {isFollowing ? "Following" : "Follow"}
    </button>
  );
}
