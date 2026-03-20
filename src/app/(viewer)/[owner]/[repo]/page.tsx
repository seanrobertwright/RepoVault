"use client";

import { use } from "react";
import Link from "next/link";

export default function RepoOverviewPage({
  params,
}: {
  params: Promise<{ owner: string; repo: string }>;
}) {
  const { owner, repo } = use(params);

  return (
    <div className="flex flex-col items-center justify-center py-16">
      <p className="text-sm text-[#8888aa] mb-4">
        Repository overview for {owner}/{repo}
      </p>
      <Link
        href={`/${owner}/${repo}/issues`}
        className="text-sm text-[#00f0ff] hover:underline"
      >
        View Issues
      </Link>
    </div>
  );
}
