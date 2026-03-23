"use client";
import Link from "next/link";

interface BreadcrumbsProps {
  owner: string; repo: string; branch: string; path: string[]; type: "tree" | "blob";
}

export function Breadcrumbs({ owner, repo, branch, path, type }: BreadcrumbsProps) {
  const segments = path.filter(Boolean);
  return (
    <nav className="flex items-center gap-1.5 text-sm font-mono overflow-x-auto">
      <Link href={`/${owner}/${repo}/tree/${branch}`} className="text-primary hover:underline shrink-0">
        {repo}
      </Link>
      {segments.map((segment, i) => {
        const isLast = i === segments.length - 1;
        const segmentPath = segments.slice(0, i + 1).join("/");
        const linkType = isLast ? type : "tree";
        return (
          <span key={segmentPath} className="flex items-center gap-1.5">
            <span className="text-muted-foreground/60">/</span>
            {isLast ? (
              <span className="text-foreground font-semibold">{segment}</span>
            ) : (
              <Link href={`/${owner}/${repo}/${linkType}/${branch}/${segmentPath}`} className="text-primary hover:underline">
                {segment}
              </Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}
