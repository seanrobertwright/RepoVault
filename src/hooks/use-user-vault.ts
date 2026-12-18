"use client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, useEffect } from "react";
import type {
  Contributions,
  FollowedUser,
  FollowedUsers,
  Followers,
  NewFollowedUser,
  Success,
  UserList,
  UserProfile,
} from "@/generated/api-types";

export type {
  Contributions as ContributionData,
  Follower,
  UserProfile,
  UserSummary as SearchUser,
} from "@/generated/api-types";

// --- Followed Users CRUD ---

export function useFollowedUsers() {
  return useQuery({
    queryKey: ["followed-users"],
    queryFn: async () => {
      const res = await fetch("/api/user-vault");
      if (!res.ok) throw new Error("Failed to fetch followed users");
      return res.json() as Promise<FollowedUsers>;
    },
    staleTime: 2 * 60 * 1000,
  });
}

export function useFollowUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (login: string) => {
      const res = await fetch("/api/user-vault", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ login } satisfies NewFollowedUser),
      });
      if (!res.ok) throw new Error("Failed to follow user");
      return res.json() as Promise<FollowedUser>;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["followed-users"] });
    },
  });
}

export function useUnfollowUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (login: string) => {
      const res = await fetch(`/api/user-vault?login=${encodeURIComponent(login)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed to unfollow user");
      return res.json() as Promise<Success>;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["followed-users"] });
    },
  });
}

// --- GitHub User Profile ---


export function useUserProfile(login: string | null) {
  return useQuery({
    queryKey: ["user-profile", login],
    queryFn: async () => {
      const res = await fetch(`/api/github/users?login=${encodeURIComponent(login!)}`);
      if (!res.ok) throw new Error("Failed to fetch user profile");
      return res.json() as Promise<UserProfile>;
    },
    enabled: !!login,
    staleTime: 5 * 60 * 1000,
  });
}

// --- Contribution Calendar ---


export function useUserContributions(login: string | null) {
  return useQuery({
    queryKey: ["user-contributions", login],
    queryFn: async () => {
      const res = await fetch(`/api/github/users/${encodeURIComponent(login!)}/contributions`);
      if (!res.ok) throw new Error("Failed to fetch contributions");
      return res.json() as Promise<Contributions>;
    },
    enabled: !!login,
    staleTime: 10 * 60 * 1000,
  });
}

// --- Followers (who follows me) ---


export function useFollowers() {
  return useQuery({
    queryKey: ["followers"],
    queryFn: async () => {
      const res = await fetch("/api/github/users/followers");
      if (!res.ok) throw new Error("Failed to fetch followers");
      return res.json() as Promise<Followers>;
    },
    staleTime: 5 * 60 * 1000,
  });
}

// --- User Search (debounced) ---


export function useUserSearch(query: string) {
  const [debouncedQuery, setDebouncedQuery] = useState(query);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query), 300);
    return () => clearTimeout(timer);
  }, [query]);

  return useQuery({
    queryKey: ["user-search", debouncedQuery],
    queryFn: async () => {
      const res = await fetch(
        `/api/github/users?search=${encodeURIComponent(debouncedQuery)}`
      );
      if (!res.ok) throw new Error("Failed to search users");
      return res.json() as Promise<UserList>;
    },
    enabled: debouncedQuery.length >= 2,
    staleTime: 60 * 1000,
  });
}

// --- User Suggestions (from vault repos) ---

export function useUserSuggestions() {
  return useQuery({
    queryKey: ["user-suggestions"],
    queryFn: async () => {
      const res = await fetch("/api/github/users?suggest=true");
      if (!res.ok) throw new Error("Failed to fetch suggestions");
      return res.json() as Promise<UserList>;
    },
    staleTime: 10 * 60 * 1000,
  });
}
