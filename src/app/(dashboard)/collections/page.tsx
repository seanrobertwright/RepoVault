import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { CollectionsClient } from "./collections-client";

export default async function CollectionsPage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/");
  }

  // Fetch collections with repo counts
  const collections = await prisma.collection.findMany({
    where: { userId: session.user.id },
    include: {
      _count: {
        select: { repoCollections: true }
      }
    },
    orderBy: { updatedAt: 'desc' }
  });

  const formattedCollections = collections.map(col => ({
    id: col.id,
    name: col.name,
    description: col.description,
    icon: col.icon,
    color: col.color,
    repoCount: col._count.repoCollections,
  }));

  return <CollectionsClient initialCollections={formattedCollections} />;
}
