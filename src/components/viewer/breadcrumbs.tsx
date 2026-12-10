"use client";
import { Link } from "@/shell/link";
import { codeHref, type CodeAddress } from "@/lib/repo-code-address";

export function Breadcrumbs({ owner, repo, branch, path }: Required<CodeAddress>) {
  const segments = path.split("/").filter(Boolean);
  return (
    <nav className="flex items-center gap-1.5 text-sm font-mono overflow-x-auto">
      <Link href={codeHref("tree", { owner, repo, branch })} className="text-primary hover:underline shrink-0">
        {repo}
      </Link>
      {segments.map((segment, i) => {
        const isLast = i === segments.length - 1;
        const segmentPath = segments.slice(0, i + 1).join("/");
        return (
          <span key={segmentPath} className="flex items-center gap-1.5">
            <span className="text-muted-foreground/60">/</span>
            {isLast ? (
              <span className="text-foreground font-semibold">{segment}</span>
            ) : (
              <Link href={codeHref("tree", { owner, repo, branch, path: segmentPath })} className="text-primary hover:underline">
                {segment}
              </Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}
