import { Link } from "@/shell/link";
import { ArrowLeft } from "lucide-react";
import type { RepoDetailPage as RepoDetailPageResponse } from "@/generated/api-types";
import { RepoDetailPanel } from "./repo-detail-panel";

/** The props of a saved repo's page, which `GET /api/pages/repos/[id]` returns. */
export type RepoDetailPageData = RepoDetailPageResponse;

export function RepoDetailPage(props: RepoDetailPageData) {
  return (
    <div className="flex flex-col gap-6 max-w-4xl border border-transparent">
      {/* Back link */}
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary transition-colors w-fit"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Dashboard
      </Link>

      <RepoDetailPanel {...props} />
    </div>
  );
}
