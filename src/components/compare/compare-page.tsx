import { splitRepoIds, type CompareSearch } from "@/lib/compare-search";
import { CompareClient } from "./compare-client";
import type { ComparePageData } from "./types";

interface ComparePageProps extends ComparePageData {
  search: CompareSearch;
}

export function ComparePage({ search: { repos, add }, ...data }: ComparePageProps) {
  if (data.allRepos.length === 0 && !add) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-4 text-center mt-20">
        <h1 className="text-2xl font-semibold text-foreground tracking-tight">
          No Repositories Found
        </h1>
        <p className="text-muted-foreground max-w-md">
          Import some repositories first before comparing them.
        </p>
      </div>
    );
  }

  return (
    <CompareClient
      {...data}
      repoIds={splitRepoIds(repos)}
      addRepo={add ?? null}
      addRepoExistingId={data.allRepos.find(({ fullName }) => fullName === add)?.id ?? null}
    />
  );
}
