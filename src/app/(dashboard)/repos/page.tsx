import { AllReposClient } from "@/components/repos/all-repos-client";
import { auth } from "@/lib/auth";
import { loadReposPage } from "@/lib/pages/repos";

export default async function AllReposPage() {
  const session = await auth();

  if (!session?.user?.id) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-4 text-center mt-20">
        <p className="text-muted-foreground">Please login to view your repositories.</p>
      </div>
    );
  }

  return <AllReposClient {...await loadReposPage(session.user.id)} />;
}
