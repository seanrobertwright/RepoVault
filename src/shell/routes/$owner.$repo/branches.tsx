import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { RepoBranches } from "@/components/viewer/repo-branches";
import { loadPage, repoBranchesPage } from "../../pages";

export const Route = createFileRoute("/$owner/$repo/branches")({
  loader: ({ context, location, params }) =>
    loadPage(context.queryClient, repoBranchesPage(params), location),
  component: BranchesPage,
});

function BranchesPage() {
  const { data } = useSuspenseQuery(repoBranchesPage(Route.useParams()));
  return <RepoBranches {...data} />;
}
