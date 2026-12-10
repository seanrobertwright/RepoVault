import { CompareClient } from "@/components/compare/compare-client";
import { auth } from "@/lib/auth";
import { loadComparePage } from "@/lib/pages/compare";

export default async function ComparePage({
  searchParams,
}: {
  searchParams: Promise<{ repos?: string; add?: string }>;
}) {
  const params = await searchParams;
  const addRepo = params.add || null;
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

  // Check if addRepo matches an existing Prisma repo by fullName
  const existingMatch = addRepo
    ? page.allRepos.find((r) => r.fullName === addRepo)
    : null;

  if (page.allRepos.length === 0 && !addRepo) {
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
      {...page}
      addRepo={addRepo}
      addRepoExistingId={existingMatch?.id || null}
    />
  );
}
