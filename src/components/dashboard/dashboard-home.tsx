import { Suspense, useRef } from "react";
import { DashboardClient } from "@/components/dashboard/dashboard-client";
import { GetSetUp } from "@/components/dashboard/get-set-up";
import { ImportButton } from "@/components/dashboard/import-button";
import type { DashboardPage } from "@/generated/api-types";

/** The props of the dashboard page, which `GET /api/pages/dashboard` returns. */
export type DashboardPageData = DashboardPage;

export function DashboardHome({ initialRepos }: DashboardPageData) {
  // Where keyboard focus goes once the checklist above it is dismissed.
  const repos = useRef<HTMLDivElement>(null);
  return (
    <>
      <GetSetUp onDismissed={() => repos.current?.focus()} />
      <div ref={repos} tabIndex={-1} className="h-full outline-none">
        <Repos initialRepos={initialRepos} />
      </div>
    </>
  );
}

function Repos({ initialRepos }: DashboardPageData) {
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
