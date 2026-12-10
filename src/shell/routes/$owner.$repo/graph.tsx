import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import RepoGraph from "@/components/graph/repo-graph";
import { loadPage, repoGraphPage } from "../../pages";

export const Route = createFileRoute("/$owner/$repo/graph")({
  loader: ({ context, location, params }) =>
    loadPage(context.queryClient, repoGraphPage(params), location),
  // Once per visit. Selecting a commit changes the address, but not the graph.
  shouldReload: ({ cause }) => cause === "enter",
  // Another repo's graph starts its own sync.
  remountDeps: ({ params }) => params,
  component: GraphPage,
});

function GraphPage() {
  const params = Route.useParams();
  const { data } = useSuspenseQuery(repoGraphPage(params));
  return <RepoGraph data={data} owner={params.owner} repo={params.repo} />;
}
