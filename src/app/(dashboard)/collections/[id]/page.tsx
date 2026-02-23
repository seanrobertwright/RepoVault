"use client";

import { use } from "react";
import Link from "next/link";
import { ArrowLeft, FolderOpen } from "lucide-react";
import { RepoGrid } from "@/components/dashboard/repo-grid";
import type { RepoCardData } from "@/components/dashboard/repo-card";

// Mock data for collection detail
const MOCK_COLLECTION = {
  id: "c1",
  name: "Frontend Frameworks",
  description: "React, Vue, Svelte, and other UI frameworks worth tracking.",
  icon: "🎨",
  color: "#00f0ff",
};

const MOCK_REPOS_IN_COLLECTION: RepoCardData[] = [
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
    id: "7",
    name: "shadcn-ui",
    owner: "shadcn-ui",
    fullName: "shadcn-ui/ui",
    description:
      "Beautifully designed components built with Radix UI and Tailwind CSS.",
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
];

export default function CollectionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);

  // In production this would fetch from the API using the id
  const collection = MOCK_COLLECTION;
  const repos = MOCK_REPOS_IN_COLLECTION;

  return (
    <div className="flex flex-col gap-6">
      {/* Back link */}
      <Link
        href="/collections"
        className="inline-flex items-center gap-1.5 text-sm text-[#8888aa] hover:text-[#00f0ff] transition-colors w-fit"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Collections
      </Link>

      {/* Header */}
      <div className="flex items-center gap-4">
        <div
          className="flex items-center justify-center w-14 h-14 rounded-xl shrink-0"
          style={{ backgroundColor: `${collection.color}15` }}
        >
          {collection.icon ? (
            <span className="text-2xl">{collection.icon}</span>
          ) : (
            <FolderOpen
              className="w-7 h-7"
              style={{
                color: collection.color,
                filter: `drop-shadow(0 0 6px ${collection.color}80)`,
              }}
            />
          )}
        </div>
        <div>
          <h1
            className="text-3xl font-bold text-[#e0e0ff] tracking-tight"
            style={{ textShadow: `0 0 20px ${collection.color}40` }}
          >
            {collection.name}
          </h1>
          {collection.description && (
            <p className="text-sm text-[#8888aa] mt-1">
              {collection.description}
            </p>
          )}
        </div>
      </div>

      {/* Stats */}
      <div className="flex items-center gap-4 text-sm text-[#8888aa]">
        <span>
          <span className="text-[#e0e0ff] font-semibold">{repos.length}</span>{" "}
          {repos.length === 1 ? "repository" : "repositories"}
        </span>
        <span className="text-[#ff2d95]/30">|</span>
        <span>
          ID: <span className="font-mono text-xs text-[#8888aa]/60">{id}</span>
        </span>
      </div>

      {/* Repos */}
      <RepoGrid repos={repos} />
    </div>
  );
}
