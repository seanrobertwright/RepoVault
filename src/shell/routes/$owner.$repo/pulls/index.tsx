import { createFileRoute } from "@tanstack/react-router";
import { PullRequestListPage } from "@/components/pulls/pull-request-list-page";

export const Route = createFileRoute("/$owner/$repo/pulls/")({
  // Another repo's list starts at its first page.
  remountDeps: ({ params }) => params,
  component: PullsPage,
});

function PullsPage() {
  const { owner, repo } = Route.useParams();
  return <PullRequestListPage owner={owner} repo={repo} />;
}
