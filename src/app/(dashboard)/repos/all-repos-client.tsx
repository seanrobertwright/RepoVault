"use client";

import { useState, useMemo } from "react";
import { RepoGrid } from "@/components/dashboard/repo-grid";
import { SearchBar } from "@/components/dashboard/search-bar";
import type { RepoCardData } from "@/components/dashboard/repo-card";

export function AllReposClient({ repos }: { repos: RepoCardData[] }) {
  const [search, setSearch] = useState("");

  const filteredRepos = useMemo(() => {
    if (!search.trim()) return repos;
    const q = search.toLowerCase();
    return repos.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.owner.toLowerCase().includes(q) ||
        r.description?.toLowerCase().includes(q) ||
        r.language?.toLowerCase().includes(q)
    );
  }, [search, repos]);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1
          className="text-3xl font-bold text-[#e0e0ff] tracking-tight"
          style={{ textShadow: "0 0 20px rgba(0, 240, 255, 0.3)" }}
        >
          All Repositories
        </h1>
        <p className="text-sm text-[#8888aa] mt-1">
          {repos.length} repos in your vault
        </p>
      </div>

      <SearchBar value={search} onChange={setSearch} />

      <RepoGrid repos={filteredRepos} />
    </div>
  );
}
