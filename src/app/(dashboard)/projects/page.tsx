import { redirect } from "next/navigation";
import { ProjectsClient } from "@/components/projects/projects-client";
import { auth } from "@/lib/auth";
import { loadProjectsPage } from "@/lib/pages/projects";

export default async function ProjectsPage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/");
  }

  return <ProjectsClient {...await loadProjectsPage(session.user.id)} />;
}
