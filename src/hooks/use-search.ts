"use client";
import { useQuery } from "@tanstack/react-query";
import type { RepoList, SearchResults } from "@/generated/api-types";

interface SearchOptions { query: string; page?: number; perPage?: number; }

async function searchGitHub(endpoint: string, q: string, page: number, perPage: number): Promise<SearchResults> {
  const params = new URLSearchParams({ q, page: String(page), per_page: String(perPage) });
  const res = await fetch(`/api/search?endpoint=${endpoint}&${params}`);
  if (!res.ok) throw new Error(`Search failed: ${res.status}`);
  return res.json();
}

export function useSearchRepos({ query, page = 1, perPage = 20 }: SearchOptions) {
  return useQuery({ queryKey: ["search", "repos", query, page], queryFn: () => searchGitHub("repositories", query, page, perPage), enabled: query.length > 0, staleTime: 5 * 60 * 1000 });
}
export function useSearchCode({ query, page = 1, perPage = 20 }: SearchOptions) {
  return useQuery({ queryKey: ["search", "code", query, page], queryFn: () => searchGitHub("code", query, page, perPage), enabled: query.length > 0, staleTime: 5 * 60 * 1000 });
}
export function useSearchIssues({ query, page = 1, perPage = 20 }: SearchOptions) {
  return useQuery({ queryKey: ["search", "issues", query, page], queryFn: () => searchGitHub("issues", `${query} type:issue`, page, perPage), enabled: query.length > 0, staleTime: 2 * 60 * 1000 });
}
export function useSearchPRs({ query, page = 1, perPage = 20 }: SearchOptions) {
  return useQuery({ queryKey: ["search", "prs", query, page], queryFn: () => searchGitHub("issues", `${query} type:pr`, page, perPage), enabled: query.length > 0, staleTime: 2 * 60 * 1000 });
}
export function useSearchUsers({ query, page = 1, perPage = 20 }: SearchOptions) {
  return useQuery({ queryKey: ["search", "users", query, page], queryFn: () => searchGitHub("users", query, page, perPage), enabled: query.length > 0, staleTime: 5 * 60 * 1000 });
}

export function useSearchVault({ query, page = 1, perPage = 20 }: SearchOptions) {
  return useQuery({
    queryKey: ["search", "vault", query, page],
    queryFn: async () => {
      const params = new URLSearchParams({
        search: query,
        page: String(page),
        limit: String(perPage),
      });
      const res = await fetch(`/api/repos?${params}`);
      if (!res.ok) throw new Error(`Vault search failed: ${res.status}`);
      const list: RepoList = await res.json();
      return list;
    },
    enabled: query.length > 0,
    staleTime: 30 * 1000,
  });
}
