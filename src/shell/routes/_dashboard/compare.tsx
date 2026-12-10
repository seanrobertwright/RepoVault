import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ComparePage } from "@/components/compare/compare-page";
import { parseCompareSearch } from "@/lib/compare-search";
import { comparePage, loadPage } from "../../pages";

export const Route = createFileRoute("/_dashboard/compare")({
  validateSearch: parseCompareSearch,
  loader: ({ context, location }) => loadPage(context.queryClient, comparePage, location),
  component: CompareRoute,
});

function CompareRoute() {
  const search = Route.useSearch();
  const { data } = useSuspenseQuery(comparePage);
  return <ComparePage {...data} search={search} />;
}
