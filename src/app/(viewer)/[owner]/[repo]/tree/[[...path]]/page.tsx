"use client";

import { use } from "react";
import { notFound } from "next/navigation";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Breadcrumbs } from "@/components/viewer/breadcrumbs";
import { RepoTree } from "@/components/viewer/repo-tree";
import { useRepoTree } from "@/hooks/use-repo-tree";
import { parseCodeAddress } from "@/lib/repo-code-address";

export default function TreePage({
  params,
}: {
  params: Promise<{ owner: string; repo: string; path?: string[] }>;
}) {
  const { owner, repo, path: segments = [] } = use(params);
  const address = parseCodeAddress(segments);
  if (!address) notFound();
  const { path } = address;
  const branch = address.branch || "main";

  const { data, isLoading, error } = useRepoTree(owner, repo, branch);

  if (isLoading) {
    return (
      <div className="p-6 space-y-4">
        <Breadcrumbs owner={owner} repo={repo} branch={branch} path={path} />
        <div className="flex items-center justify-center py-16">
          <Loader2 className="w-6 h-6 text-primary animate-spin" />
          <span className="ml-3 text-muted-foreground">Loading repository tree...</span>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 space-y-4">
        <Breadcrumbs owner={owner} repo={repo} branch={branch} path={path} />
        <div className="flex items-center justify-center py-16">
          <div className="text-center">
            <AlertTriangle className="w-8 h-8 text-destructive mx-auto mb-3" />
            <h2 className="text-lg font-semibold text-destructive mb-1">Failed to load</h2>
            <p className="text-muted-foreground text-sm">{error?.message || "Unknown error"}</p>
          </div>
        </div>
      </div>
    );
  }

  return <RepoTree owner={owner} repo={repo} branch={branch} path={path} {...data} />;
}
