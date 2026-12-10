import { TrendingClient } from "./trending-client";

export function TrendingPage() {
  return (
    <div className="flex flex-col gap-6 max-w-5xl mx-auto">
      <div>
        <h1 className="text-2xl font-semibold text-foreground flex items-center gap-3 tracking-tight">
          Trending Repositories
        </h1>
        <p className="text-sm text-muted-foreground mt-2 max-w-2xl">
          RepoVault scans the latest globally trending repositories and uses AI to recommend projects tailored specifically to your interests based on your existing library.
        </p>
      </div>

      <TrendingClient />
    </div>
  );
}
