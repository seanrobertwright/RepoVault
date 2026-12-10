import { createFileRoute } from "@tanstack/react-router";
import { PullRequestDetailPage } from "@/components/pulls/pull-request-detail-page";
import { requireNumbers } from "../../../number-params";

export const Route = createFileRoute("/$owner/$repo/pulls/$number")({
  beforeLoad: ({ params }) => requireNumbers(params.number),
  // Another pull request's page starts without this one's unsent review.
  remountDeps: ({ params }) => params,
  component: PullPage,
});

function PullPage() {
  const { owner, repo, number } = Route.useParams();
  return <PullRequestDetailPage owner={owner} repo={repo} number={Number(number)} />;
}
