"use client";

import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";
import type { GraphDataDTO } from "./graph-data";

/**
 * SSR-false client-island boundary (D-15). The RSC `page.tsx` must NEVER import
 * Pixi directly — Pixi touches `window`/WebGL at module load, so the entire
 * `CommitGraphPanel` subtree is loaded via `dynamic({ ssr: false })`, mirroring
 * the repo's only other such island (`code-editor.tsx`). The GRAPH-02 progress
 * skeleton is a later plan; a minimal centered spinner is the fallback here.
 */
const CommitGraphPanel = dynamic(() => import("./CommitGraphPanel"), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center h-[600px] rounded-lg border border-border bg-[var(--background-card)]">
      <Loader2 className="w-5 h-5 text-primary animate-spin" />
    </div>
  ),
});

export default function GraphClient({
  data,
  owner,
  repo,
}: {
  data: GraphDataDTO;
  owner: string;
  repo: string;
}) {
  return <CommitGraphPanel data={data} owner={owner} repo={repo} />;
}
