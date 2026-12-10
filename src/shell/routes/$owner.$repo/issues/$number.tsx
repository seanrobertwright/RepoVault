import { createFileRoute } from "@tanstack/react-router";
import { IssueDetailPage } from "@/components/issues/issue-detail-page";
import { requireNumbers } from "../../../number-params";

export const Route = createFileRoute("/$owner/$repo/issues/$number")({
  beforeLoad: ({ params }) => requireNumbers(params.number),
  // Another issue's page starts without this one's unsent comment.
  remountDeps: ({ params }) => params,
  component: IssuePage,
});

function IssuePage() {
  const { owner, repo, number } = Route.useParams();
  return <IssueDetailPage owner={owner} repo={repo} number={Number(number)} />;
}
