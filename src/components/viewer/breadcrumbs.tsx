"use client";

import Link from "next/link";

interface BreadcrumbsProps {
  owner: string;
  repo: string;
  branch: string;
  path: string[];
  type: "tree" | "blob";
}

export function Breadcrumbs({ owner, repo, branch, path, type }: BreadcrumbsProps) {
  return (
    <nav className="flex items-center gap-1 text-sm font-mono overflow-x-auto py-2">
      <Link
        href={`/${owner}/${repo}`}
        className="text-neon-cyan hover:text-neon-pink transition-colors"
      >
        {repo}
      </Link>

      <span className="text-foreground-muted">/</span>

      <Link
        href={`/${owner}/${repo}/tree/${branch}`}
        className="text-neon-cyan hover:text-neon-pink transition-colors"
      >
        {branch}
      </Link>

      {path.map((segment, i) => {
        const fullPath = path.slice(0, i + 1).join("/");
        const isLast = i === path.length - 1;
        const segType = isLast ? type : "tree";

        return (
          <span key={fullPath} className="flex items-center gap-1">
            <span className="text-foreground-muted">/</span>
            {isLast ? (
              <span className="text-foreground">{segment}</span>
            ) : (
              <Link
                href={`/${owner}/${repo}/${segType}/${branch}/${fullPath}`}
                className="text-neon-cyan hover:text-neon-pink transition-colors"
              >
                {segment}
              </Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}
