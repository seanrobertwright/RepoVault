"use client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, useEffect } from "react";

// --- Followed Users CRUD ---

export function useFollowedUsers() {
  return useQuery({
    queryKey: ["followed-users"],
    queryFn: async () => {
      const res = await fetch("/api/user-vault");
      if (!res.ok) throw new Error("Failed to fetch followed users");
      return res.json() as Promise<{
        users: Array<{ id: string; login: string; followedAt: string }>;
      }>;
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
        body: JSON.stringify({ login }),
      });
      if (!res.ok) throw new Error("Failed to follow user");
      return res.json();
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
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["followed-users"] });
    },
  });
}

// --- GitHub User Profile ---

export interface UserProfile {
  login: string;
  avatar_url: string;
  name: string | null;
  bio: string | null;
  public_repos: number;
  followers: number;
  following: number;
  company: string | null;
  location: string | null;
  blog: string | null;
  pinnedRepos: Array<{
    name: string;
    description: string | null;
    stargazerCount: number;
    primaryLanguage: { name: string; color: string } | null;
  }>;
}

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

export interface ContributionData {
  totalContributions: number;
  weeks: Array<{
    contributionDays: Array<{
      date: string;
      count: number;
      color: string;
    }>;
  }>;
}

export function useUserContributions(login: string | null) {
  return useQuery({
    queryKey: ["user-contributions", login],
    queryFn: async () => {
      const res = await fetch(`/api/github/users/${encodeURIComponent(login!)}/contributions`);
      if (!res.ok) throw new Error("Failed to fetch contributions");
      return res.json() as Promise<ContributionData>;
    },
    enabled: !!login,
    staleTime: 10 * 60 * 1000,
  });
}

// --- Followers (who follows me) ---

export interface Follower {
  login: string;
  avatar_url: string;
  followingBack: boolean;
}

export function useFollowers() {
  return useQuery({
    queryKey: ["followers"],
    queryFn: async () => {
      const res = await fetch("/api/github/users/followers");
      if (!res.ok) throw new Error("Failed to fetch followers");
      return res.json() as Promise<{ followers: Follower[] }>;
    },
    staleTime: 5 * 60 * 1000,
  });
}

// --- User Search (debounced) ---

export interface SearchUser {
  login: string;
  avatar_url: string;
  name: string | null;
  bio: string | null;
  public_repos: number;
  followers: number;
}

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
      return res.json() as Promise<{ users: SearchUser[] }>;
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
      return res.json() as Promise<{ users: SearchUser[] }>;
    },
    staleTime: 10 * 60 * 1000,
  });
}
