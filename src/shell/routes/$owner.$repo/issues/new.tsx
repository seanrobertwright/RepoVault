import { createFileRoute } from "@tanstack/react-router";
import { NewIssuePage } from "@/components/issues/new-issue-page";

export const Route = createFileRoute("/$owner/$repo/issues/new")({
  remountDeps: ({ params }) => params,
  component: NewPage,
});

function NewPage() {
  const { owner, repo } = Route.useParams();
  return <NewIssuePage owner={owner} repo={repo} />;
}
