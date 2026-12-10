import { Suspense } from "react";
import { DashboardClient } from "@/components/dashboard/dashboard-client";
import { ImportButton } from "@/components/dashboard/import-button";
import type { RepoCardData } from "@/components/dashboard/repo-card";

/** The props of the dashboard page, which `GET /api/pages/dashboard` returns. */
export interface DashboardPageData {
  initialRepos: RepoCardData[];
}

export function DashboardHome({ initialRepos }: DashboardPageData) {
  // Signed in, but nothing has been imported yet
  if (initialRepos.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-6 text-center mt-20">
        <h1 className="text-3xl font-bold text-foreground tracking-tight" style={{ textShadow: "var(--glow-muted)" }}>
          No Repositories Found
        </h1>
        <p className="text-muted-foreground max-w-md">
          Click the sync button below to import your starred and forked repositories from GitHub.
        </p>
        <ImportButton />
      </div>
    );
  }

  return (
    <Suspense fallback={<div className="text-muted-foreground text-center mt-20">Loading dashboard...</div>}>
      <DashboardClient initialRepos={initialRepos} />
    </Suspense>
  );
}
