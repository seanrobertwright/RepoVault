import { createFileRoute } from "@tanstack/react-router";
import { SearchClient } from "@/components/search/search-client";

export const Route = createFileRoute("/_dashboard/search")({
  component: SearchClient,
});
