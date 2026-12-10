import { createFileRoute } from "@tanstack/react-router";
import { IssueDetailPage } from "@/components/issues/issue-detail-page";
import { issueQuery } from "@/hooks/use-issues";
import { requireNumbers } from "../../../number-params";
import { loadPage } from "../../../pages";

export const Route = createFileRoute("/$owner/$repo/issues/$number")({
  beforeLoad: ({ params }) => requireNumbers(params.number),
  loader: ({ context, location, params: { owner, repo, number } }) =>
    loadPage(context.queryClient, issueQuery(owner, repo, Number(number)), location),
  // Another issue's page starts without this one's unsent comment.
  remountDeps: ({ params }) => params,
  component: IssuePage,
});

function IssuePage() {
  const { owner, repo, number } = Route.useParams();
  return <IssueDetailPage owner={owner} repo={repo} number={Number(number)} />;
}
