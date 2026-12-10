import { notFound } from "next/navigation";
import { RepoDetailPage } from "@/components/repos/repo-detail-page";
import { auth } from "@/lib/auth";
import { loadRepoDetailPage } from "@/lib/pages/repos";

export default async function SavedRepoPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) {
    return notFound();
  }

  const { id } = await params;
  const page = await loadRepoDetailPage(session.user.id, id);
  if (!page) {
    return notFound();
  }

  return <RepoDetailPage {...page} />;
}
