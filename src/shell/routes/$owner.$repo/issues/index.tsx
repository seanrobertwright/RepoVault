import { createFileRoute } from "@tanstack/react-router";
import { IssueListPage } from "@/components/issues/issue-list-page";

export const Route = createFileRoute("/$owner/$repo/issues/")({
  // Another repo's list starts at its first page.
  remountDeps: ({ params }) => params,
  component: IssuesPage,
});

function IssuesPage() {
  const { owner, repo } = Route.useParams();
  return <IssueListPage owner={owner} repo={repo} />;
}
