import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { RepoOverview } from "@/components/viewer/repo-overview";
import { loadPage, repoOverviewPage } from "../../pages";

export const Route = createFileRoute("/$owner/$repo/")({
  loader: ({ context, location, params }) =>
    loadPage(context.queryClient, repoOverviewPage(params), location),
  // Another repo's page starts afresh.
  remountDeps: ({ params }) => params,
  component: RepoHomePage,
});

function RepoHomePage() {
  const params = Route.useParams();
  const { data } = useSuspenseQuery(repoOverviewPage(params));
  return <RepoOverview owner={params.owner} name={params.repo} {...data} />;
}
