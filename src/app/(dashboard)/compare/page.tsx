import { ComparePage } from "@/components/compare/compare-page";
import { auth } from "@/lib/auth";
import { parseCompareSearch } from "@/lib/compare-search";
import { loadComparePage } from "@/lib/pages/compare";

export default async function CompareReposPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const search = parseCompareSearch(await searchParams);
  const session = await auth();

  if (!session?.user?.id) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-4 text-center mt-20">
        <h1 className="text-2xl font-semibold text-foreground tracking-tight">
          Repo Comparison
        </h1>
        <p className="text-muted-foreground max-w-md">
          Please login with your GitHub account to compare repositories.
        </p>
      </div>
    );
  }

  const page = await loadComparePage(session.user.id);

  return <ComparePage {...page} search={search} />;
}
