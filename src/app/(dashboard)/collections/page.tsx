import { redirect } from "next/navigation";
import { CollectionsClient } from "@/components/collections/collections-client";
import { auth } from "@/lib/auth";
import { loadCollectionsPage } from "@/lib/pages/collections";

export default async function CollectionsPage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/");
  }

  return <CollectionsClient {...await loadCollectionsPage(session.user.id)} />;
}
