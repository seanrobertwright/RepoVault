import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { AllReposClient } from "@/components/repos/all-repos-client";
import { loadPage, reposPage } from "../../../pages";

export const Route = createFileRoute("/_dashboard/repos/")({
  loader: ({ context, location }) => loadPage(context.queryClient, reposPage, location),
  component: ReposPage,
});

function ReposPage() {
  const { data } = useSuspenseQuery(reposPage);
  return <AllReposClient {...data} />;
}
