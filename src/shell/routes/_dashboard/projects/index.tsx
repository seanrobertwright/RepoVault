import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ProjectsClient } from "@/components/projects/projects-client";
import { loadPage, projectsPage } from "../../../pages";

export const Route = createFileRoute("/_dashboard/projects/")({
  loader: ({ context, location }) => loadPage(context.queryClient, projectsPage, location),
  component: ProjectsPage,
});

function ProjectsPage() {
  const { data } = useSuspenseQuery(projectsPage);
  return <ProjectsClient {...data} />;
}
