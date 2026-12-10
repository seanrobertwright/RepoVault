"use client";

import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";

/**
 * SSR-false client-island boundary (D-15). The row graph reads the browser theme
 * (`readLaneColors` via `getComputedStyle`) and live relative times at render, so
 * it is loaded via `dynamic({ ssr: false })`. A minimal centered spinner is the
 * fallback.
 */
const GraphClient = dynamic(() => import("@/components/graph/repo-graph"), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center h-[600px] rounded-lg border border-border bg-[var(--background-card)]">
      <Loader2 className="w-5 h-5 text-primary animate-spin" />
    </div>
  ),
});

export default GraphClient;
