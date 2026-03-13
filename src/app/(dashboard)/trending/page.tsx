import { auth } from "@/lib/auth";
import { TrendingClient } from "./trending-client";

export default async function TrendingPage() {
  const session = await auth();

  if (!session?.user?.id) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4 text-center">
        <h1 className="text-2xl font-bold text-[#e0e0ff]">Login Required</h1>
        <p className="text-[#8888aa]">You must be logged in to view AI recommendations.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 max-w-5xl mx-auto">
      <div>
        <h1
          className="text-3xl font-bold text-[#ff8c00] flex items-center gap-3 tracking-tight"
          style={{ textShadow: "0 0 20px rgba(255, 140, 0, 0.3)" }}
        >
          Trending Repositories
        </h1>
        <p className="text-sm text-[#8888aa] mt-2 max-w-2xl">
          Powered by Claude 3.5 Haiku, RepoVault scans the latest globally trending repositories and recommends projects tailored specifically to your interests based on your existing library.
        </p>
      </div>

      <TrendingClient />
    </div>
  );
}
