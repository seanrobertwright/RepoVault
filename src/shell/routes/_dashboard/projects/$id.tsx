import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ProjectDetailClient } from "@/components/projects/project-detail-client";
import { loadPage, projectDetailPage } from "../../../pages";

export const Route = createFileRoute("/_dashboard/projects/$id")({
  loader: ({ context, location, params }) =>
    loadPage(context.queryClient, projectDetailPage(params.id), location),
  // Another project's page starts afresh.
  remountDeps: ({ params }) => params,
  component: ProjectDetailPage,
});

function ProjectDetailPage() {
  const { id } = Route.useParams();
  const { data } = useSuspenseQuery(projectDetailPage(id));
  return <ProjectDetailClient {...data} />;
}
