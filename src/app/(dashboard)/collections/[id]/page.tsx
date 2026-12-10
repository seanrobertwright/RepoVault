import { notFound } from "next/navigation";
import { CollectionDetailClient } from "@/components/collections/collection-detail-client";
import { auth } from "@/lib/auth";
import { loadCollectionDetailPage } from "@/lib/pages/collections";

export default async function CollectionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) {
    return notFound();
  }

  const { id } = await params;
  const page = await loadCollectionDetailPage(session.user.id, id);
  if (!page) {
    return notFound();
  }

  return <CollectionDetailClient {...page} />;
}
