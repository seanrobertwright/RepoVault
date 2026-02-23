"use client";

import { use } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { RepoDetailPanel } from "@/components/repos/repo-detail-panel";

// Mock data for development
const MOCK_REPO = {
  id: "1",
  name: "next.js",
  owner: "vercel",
  fullName: "vercel/next.js",
  description:
    "The React Framework for the Web. Build full-stack applications with the power of React. Server Components, App Router, and more.",
  url: "https://github.com/vercel/next.js",
  homepage: "https://nextjs.org",
  language: "TypeScript",
  stargazersCount: 128000,
  forksCount: 27400,
  openIssuesCount: 2340,
  isArchived: false,
  isFork: false,
  source: "star",
  lastActivityAt: new Date(Date.now() - 86400000).toISOString(),
  latestRelease: "v15.2.0",
  latestReleaseAt: new Date(Date.now() - 86400000 * 3).toISOString(),
  notes: "Great framework. Check out the new App Router patterns.",
  tags: [
    { id: "t1", name: "framework", color: "#00f0ff" },
    { id: "t2", name: "react", color: "#ff2d95" },
  ],
  collections: [
    { id: "c1", name: "Frontend Frameworks", color: "#00f0ff" },
  ],
};

const MOCK_AVAILABLE_TAGS = [
  { id: "t1", name: "framework", color: "#00f0ff" },
  { id: "t2", name: "react", color: "#ff2d95" },
  { id: "t3", name: "language", color: "#b44dff" },
  { id: "t4", name: "orm", color: "#39ff14" },
  { id: "t5", name: "css", color: "#ff6e27" },
  { id: "t6", name: "runtime", color: "#00f0ff" },
  { id: "t7", name: "validation", color: "#ff2d95" },
  { id: "t8", name: "ui", color: "#b44dff" },
];

export default function RepoDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);

  // In production this would fetch from the API using the id
  const repo = MOCK_REPO;

  return (
    <div className="flex flex-col gap-6 max-w-4xl">
      {/* Back link */}
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-sm text-[#8888aa] hover:text-[#00f0ff] transition-colors w-fit"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Dashboard
      </Link>

      <RepoDetailPanel
        repo={{ ...repo, id }}
        availableTags={MOCK_AVAILABLE_TAGS}
      />
    </div>
  );
}
