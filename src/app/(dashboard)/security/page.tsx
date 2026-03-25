import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { SecurityDashboardClient } from "./security-dashboard-client";

export default async function SecurityPage() {
  const session = await auth();

  if (!session?.user?.id) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-4 text-center mt-20">
        <p className="text-muted-foreground">Please login to view security overview.</p>
      </div>
    );
  }

  // Fetch all vault repos (owner + name needed for security API calls)
  const repos = await prisma.repo.findMany({
    where: { userId: session.user.id },
    select: { id: true, owner: true, name: true, fullName: true },
    orderBy: { stargazersCount: "desc" },
  });

  const vaultRepos = repos.map((r) => ({
    id: r.id,
    owner: r.owner,
    name: r.name,
    fullName: r.fullName,
  }));

  return <SecurityDashboardClient repos={vaultRepos} />;
}
