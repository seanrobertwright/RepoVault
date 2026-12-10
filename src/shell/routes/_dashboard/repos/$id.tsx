import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { RepoDetailPage } from "@/components/repos/repo-detail-page";
import { loadPage, repoDetailPage } from "../../../pages";

export const Route = createFileRoute("/_dashboard/repos/$id")({
  loader: ({ context, location, params }) =>
    loadPage(context.queryClient, repoDetailPage(params.id), location),
  // Another repo's page starts afresh.
  remountDeps: ({ params }) => params,
  component: SavedRepoPage,
});

function SavedRepoPage() {
  const { id } = Route.useParams();
  const { data } = useSuspenseQuery(repoDetailPage(id));
  return <RepoDetailPage {...data} />;
}
