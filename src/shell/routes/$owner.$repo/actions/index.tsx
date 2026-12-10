import { createFileRoute } from "@tanstack/react-router";
import { ActionsPage } from "@/components/actions/actions-page";

export const Route = createFileRoute("/$owner/$repo/actions/")({
  remountDeps: ({ params }) => params,
  component: OverviewPage,
});

function OverviewPage() {
  const { owner, repo } = Route.useParams();
  return <ActionsPage owner={owner} repo={repo} />;
}
