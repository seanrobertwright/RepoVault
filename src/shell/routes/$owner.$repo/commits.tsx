import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { RepoCommits } from "@/components/viewer/repo-commits";
import { loadPage, repoCommitsPage } from "../../pages";

export const Route = createFileRoute("/$owner/$repo/commits")({
  // "?path=" asks for the commits of one file.
  validateSearch: (search: Record<string, unknown>): { path?: string } => ({
    path: typeof search.path === "string" && search.path ? search.path : undefined,
  }),
  loaderDeps: ({ search: { path } }) => ({ path }),
  loader: ({ context, location, params, deps }) =>
    loadPage(context.queryClient, repoCommitsPage(params, deps.path), location),
  component: CommitsPage,
});

function CommitsPage() {
  const { path } = Route.useLoaderDeps();
  const { data } = useSuspenseQuery(repoCommitsPage(Route.useParams(), path));
  return <RepoCommits {...data} path={path} />;
}
