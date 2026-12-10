import { notFound } from "next/navigation";
import { ProjectDetailClient } from "@/components/projects/project-detail-client";
import { auth } from "@/lib/auth";
import { loadProjectDetailPage } from "@/lib/pages/projects";

export default async function ProjectDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) {
    return notFound();
  }

  const { id } = await params;
  const page = await loadProjectDetailPage(session.user.id, id);
  if (!page) {
    return notFound();
  }

  return <ProjectDetailClient {...page} />;
}
