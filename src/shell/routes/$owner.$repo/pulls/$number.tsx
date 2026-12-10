import { createFileRoute } from "@tanstack/react-router";
import { PullRequestDetailPage } from "@/components/pulls/pull-request-detail-page";
import { pullRequestQuery } from "@/hooks/use-pr";
import { requireNumbers } from "../../../number-params";
import { loadPage } from "../../../pages";

export const Route = createFileRoute("/$owner/$repo/pulls/$number")({
  beforeLoad: ({ params }) => requireNumbers(params.number),
  loader: ({ context, location, params: { owner, repo, number } }) =>
    loadPage(context.queryClient, pullRequestQuery(owner, repo, Number(number)), location),
  // Another pull request's page starts without this one's unsent review.
  remountDeps: ({ params }) => params,
  component: PullPage,
});

function PullPage() {
  const { owner, repo, number } = Route.useParams();
  return <PullRequestDetailPage owner={owner} repo={repo} number={Number(number)} />;
}
