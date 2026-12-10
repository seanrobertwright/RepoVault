import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { NewPullRequestPage } from "@/components/pulls/new-pull-request-page";
import { loadPage, newPullRequestPage } from "../../../pages";

export const Route = createFileRoute("/$owner/$repo/pulls/new")({
  loader: ({ context, location, params }) =>
    loadPage(context.queryClient, newPullRequestPage(params), location),
  // Another repo's form starts empty, on that repo's default branch.
  remountDeps: ({ params }) => params,
  component: NewPage,
});

function NewPage() {
  const { owner, repo } = Route.useParams();
  const { data } = useSuspenseQuery(newPullRequestPage({ owner, repo }));
  return <NewPullRequestPage owner={owner} repo={repo} {...data} />;
}
