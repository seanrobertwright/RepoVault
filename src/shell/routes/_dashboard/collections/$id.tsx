import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { CollectionDetailClient } from "@/components/collections/collection-detail-client";
import { collectionDetailPage, loadPage } from "../../../pages";

export const Route = createFileRoute("/_dashboard/collections/$id")({
  loader: ({ context, location, params }) =>
    loadPage(context.queryClient, collectionDetailPage(params.id), location),
  // Another collection's page starts afresh.
  remountDeps: ({ params }) => params,
  component: CollectionDetailPage,
});

function CollectionDetailPage() {
  const { id } = Route.useParams();
  const { data } = useSuspenseQuery(collectionDetailPage(id));
  return <CollectionDetailClient {...data} />;
}
