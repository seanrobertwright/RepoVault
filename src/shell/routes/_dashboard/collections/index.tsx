import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { CollectionsClient } from "@/components/collections/collections-client";
import { collectionsPage, loadPage } from "../../../pages";

export const Route = createFileRoute("/_dashboard/collections/")({
  loader: ({ context, location }) => loadPage(context.queryClient, collectionsPage, location),
  component: CollectionsPage,
});

function CollectionsPage() {
  const { data } = useSuspenseQuery(collectionsPage);
  return <CollectionsClient {...data} />;
}
