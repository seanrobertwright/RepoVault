import { TrendingPage } from "@/components/trending/trending-page";
import { auth } from "@/lib/auth";

export default async function TrendingRoute() {
  const session = await auth();

  if (!session?.user?.id) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4 text-center">
        <h1 className="text-2xl font-bold text-foreground">Login Required</h1>
        <p className="text-muted-foreground">You must be logged in to view AI recommendations.</p>
      </div>
    );
  }

  return <TrendingPage />;
}
