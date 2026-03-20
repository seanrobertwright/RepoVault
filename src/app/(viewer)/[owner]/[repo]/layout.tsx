"use client";

import { use } from "react";
import Link from "next/link";
import { ArrowLeft, GitPullRequest, Code, Home } from "lucide-react";

export default function RepoViewerLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ owner: string; repo: string }>;
}) {
  const { owner, repo } = use(params);

  return (
    <div className="min-h-screen bg-[#0a0a14] text-[#e0e0ff]">
      {/* Top nav bar */}
      <header className="sticky top-0 z-30 bg-[#0a0a14]/90 backdrop-blur-md border-b border-[#2a2a3a]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-14">
            {/* Left: back + repo name */}
            <div className="flex items-center gap-3">
              <Link
                href="/"
                className="p-1.5 rounded-lg text-[#8888aa] hover:text-[#00f0ff] hover:bg-[#16162a] transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
              </Link>
              <div className="flex items-center gap-1.5 text-sm">
                <Link
                  href={`https://github.com/${owner}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#8888aa] hover:text-[#00f0ff] transition-colors"
                >
                  {owner}
                </Link>
                <span className="text-[#8888aa]/50">/</span>
                <span
                  className="font-bold text-[#e0e0ff]"
                  style={{ textShadow: "0 0 15px rgba(0, 240, 255, 0.3)" }}
                >
                  {repo}
                </span>
              </div>
            </div>

            {/* Right: external link */}
            <a
              href={`https://github.com/${owner}/${repo}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-[#8888aa] hover:text-[#00f0ff] transition-colors"
            >
              View on GitHub
            </a>
          </div>

          {/* Tab navigation */}
          <nav className="flex gap-1 -mb-px">
            <Link
              href={`/${owner}/${repo}`}
              className="flex items-center gap-2 px-4 py-2 text-sm text-[#8888aa] hover:text-[#00f0ff] transition-colors border-b-2 border-transparent"
            >
              <Code className="w-4 h-4" />
              Code
            </Link>
            <Link
              href={`/${owner}/${repo}/pulls`}
              className="flex items-center gap-2 px-4 py-2 text-sm text-[#8888aa] hover:text-[#00f0ff] transition-colors border-b-2 border-transparent"
            >
              <GitPullRequest className="w-4 h-4" />
              Pull Requests
            </Link>
          </nav>
        </div>
      </header>

      {/* Main content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {children}
      </main>
    </div>
  );
}
