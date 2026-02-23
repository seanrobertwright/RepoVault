"use client";

import { useState, useMemo } from "react";
import { StatsBar } from "@/components/dashboard/stats-bar";
import { RepoGrid } from "@/components/dashboard/repo-grid";
import { SearchBar } from "@/components/dashboard/search-bar";
import { FilterChips, type FilterChip } from "@/components/dashboard/filter-chips";
import type { RepoCardData } from "@/components/dashboard/repo-card";

// ---------------------------------------------------------------------------
// Mock data for development -- renders a beautiful dashboard without a DB
// ---------------------------------------------------------------------------
const MOCK_REPOS: RepoCardData[] = [
  {
    id: "1",
    name: "next.js",
    owner: "vercel",
    fullName: "vercel/next.js",
    description:
      "The React Framework for the Web. Build full-stack applications with the power of React.",
    language: "TypeScript",
    stargazersCount: 128000,
    forksCount: 27400,
    source: "star",
    lastActivityAt: new Date(Date.now() - 86400000).toISOString(),
    latestRelease: "v15.2.0",
    url: "https://github.com/vercel/next.js",
    tags: [
      { id: "t1", name: "framework", color: "#00f0ff" },
      { id: "t2", name: "react", color: "#ff2d95" },
    ],
  },
  {
    id: "2",
    name: "rust",
    owner: "rust-lang",
    fullName: "rust-lang/rust",
    description:
      "Empowering everyone to build reliable and efficient software. A language for performance and safety.",
    language: "Rust",
    stargazersCount: 99800,
    forksCount: 12900,
    source: "star",
    lastActivityAt: new Date(Date.now() - 172800000).toISOString(),
    latestRelease: "1.82.0",
    url: "https://github.com/rust-lang/rust",
    tags: [{ id: "t3", name: "language", color: "#b44dff" }],
  },
  {
    id: "3",
    name: "prisma",
    owner: "prisma",
    fullName: "prisma/prisma",
    description:
      "Next-generation ORM for Node.js & TypeScript. Type-safe database access at scale.",
    language: "TypeScript",
    stargazersCount: 40200,
    forksCount: 1580,
    source: "star",
    lastActivityAt: new Date(Date.now() - 259200000).toISOString(),
    latestRelease: "v7.4.1",
    url: "https://github.com/prisma/prisma",
    tags: [
      { id: "t4", name: "orm", color: "#39ff14" },
      { id: "t1", name: "framework", color: "#00f0ff" },
    ],
  },
  {
    id: "4",
    name: "tailwindcss",
    owner: "tailwindlabs",
    fullName: "tailwindlabs/tailwindcss",
    description:
      "A utility-first CSS framework for rapid UI development with composable classes.",
    language: "CSS",
    stargazersCount: 84500,
    forksCount: 4280,
    source: "star",
    lastActivityAt: new Date(Date.now() - 345600000).toISOString(),
    latestRelease: "v4.0.0",
    url: "https://github.com/tailwindlabs/tailwindcss",
    tags: [{ id: "t5", name: "css", color: "#ff6e27" }],
  },
  {
    id: "5",
    name: "deno",
    owner: "denoland",
    fullName: "denoland/deno",
    description:
      "A modern runtime for JavaScript and TypeScript. Secure by default, built on V8 and Rust.",
    language: "Rust",
    stargazersCount: 97200,
    forksCount: 5360,
    source: "fork",
    lastActivityAt: new Date(Date.now() - 604800000).toISOString(),
    latestRelease: "v2.1.0",
    url: "https://github.com/denoland/deno",
    tags: [
      { id: "t6", name: "runtime", color: "#00f0ff" },
      { id: "t3", name: "language", color: "#b44dff" },
    ],
  },
  {
    id: "6",
    name: "zod",
    owner: "colinhacks",
    fullName: "colinhacks/zod",
    description:
      "TypeScript-first schema validation with static type inference.",
    language: "TypeScript",
    stargazersCount: 35600,
    forksCount: 1230,
    source: "star",
    lastActivityAt: new Date(Date.now() - 432000000).toISOString(),
    latestRelease: "v3.24.0",
    url: "https://github.com/colinhacks/zod",
    tags: [{ id: "t7", name: "validation", color: "#ff2d95" }],
  },
  {
    id: "7",
    name: "shadcn-ui",
    owner: "shadcn-ui",
    fullName: "shadcn-ui/ui",
    description:
      "Beautifully designed components built with Radix UI and Tailwind CSS. Copy and paste into your apps.",
    language: "TypeScript",
    stargazersCount: 78400,
    forksCount: 4890,
    source: "star",
    lastActivityAt: new Date(Date.now() - 518400000).toISOString(),
    latestRelease: null,
    url: "https://github.com/shadcn-ui/ui",
    tags: [
      { id: "t8", name: "ui", color: "#b44dff" },
      { id: "t2", name: "react", color: "#ff2d95" },
    ],
  },
  {
    id: "8",
    name: "bun",
    owner: "oven-sh",
    fullName: "oven-sh/bun",
    description:
      "Incredibly fast JavaScript runtime, bundler, test runner, and package manager all in one.",
    language: "Zig",
    stargazersCount: 74300,
    forksCount: 2710,
    source: "star",
    lastActivityAt: new Date(Date.now() - 86400000 * 2).toISOString(),
    latestRelease: "v1.2.0",
    url: "https://github.com/oven-sh/bun",
    tags: [{ id: "t6", name: "runtime", color: "#00f0ff" }],
  },
  {
    id: "9",
    name: "drizzle-orm",
    owner: "drizzle-team",
    fullName: "drizzle-team/drizzle-orm",
    description:
      "Headless TypeScript ORM with a head. Runs on Bun, Node, Deno, and Cloudflare Workers.",
    language: "TypeScript",
    stargazersCount: 25900,
    forksCount: 650,
    source: "manual",
    lastActivityAt: new Date(Date.now() - 86400000 * 5).toISOString(),
    latestRelease: "v0.38.0",
    url: "https://github.com/drizzle-team/drizzle-orm",
    tags: [{ id: "t4", name: "orm", color: "#39ff14" }],
  },
];

export default function DashboardPage() {
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<FilterChip[]>([]);

  const filteredRepos = useMemo(() => {
    let result = MOCK_REPOS;

    // Search filter
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (r) =>
          r.name.toLowerCase().includes(q) ||
          r.owner.toLowerCase().includes(q) ||
          r.description?.toLowerCase().includes(q) ||
          r.language?.toLowerCase().includes(q)
      );
    }

    // Active filters
    for (const filter of filters) {
      if (filter.type === "language") {
        result = result.filter(
          (r) => r.language?.toLowerCase() === filter.label.toLowerCase()
        );
      } else if (filter.type === "source") {
        result = result.filter(
          (r) => r.source.toLowerCase() === filter.label.toLowerCase()
        );
      } else if (filter.type === "tag") {
        result = result.filter((r) =>
          r.tags?.some(
            (t) => t.name.toLowerCase() === filter.label.toLowerCase()
          )
        );
      }
    }

    return result;
  }, [search, filters]);

  // Compute stats from all repos (not filtered)
  const stats = useMemo(() => {
    const languages = new Set(
      MOCK_REPOS.map((r) => r.language).filter(Boolean)
    );
    return {
      totalRepos: MOCK_REPOS.length,
      starredCount: MOCK_REPOS.filter((r) => r.source === "star").length,
      forkedCount: MOCK_REPOS.filter((r) => r.source === "fork").length,
      languageCount: languages.size,
    };
  }, []);

  const handleRemoveFilter = (id: string) => {
    setFilters((prev) => prev.filter((f) => f.id !== id));
  };

  const handleClearAll = () => {
    setFilters([]);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Page header */}
      <div>
        <h1
          className="text-3xl font-bold text-[#e0e0ff] tracking-tight"
          style={{ textShadow: "0 0 20px rgba(0, 240, 255, 0.3)" }}
        >
          Dashboard
        </h1>
        <p className="text-sm text-[#8888aa] mt-1">
          Your repository vault at a glance
        </p>
      </div>

      {/* Stats */}
      <StatsBar {...stats} />

      {/* Search + Filters */}
      <div className="flex flex-col gap-3">
        <SearchBar value={search} onChange={setSearch} />
        <FilterChips
          filters={filters}
          onRemove={handleRemoveFilter}
          onClearAll={handleClearAll}
        />
      </div>

      {/* Repo Grid */}
      <RepoGrid repos={filteredRepos} />
    </div>
  );
}
