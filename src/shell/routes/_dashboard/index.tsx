import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { DashboardHome } from "@/components/dashboard/dashboard-home";
import { dashboardPage, loadPage } from "../../pages";

export const Route = createFileRoute("/_dashboard/")({
  loader: ({ context, location }) => loadPage(context.queryClient, dashboardPage, location),
  // Once per visit. Changing a filter changes the address, but not the repos.
  shouldReload: ({ cause }) => cause === "enter",
  component: DashboardPage,
});

function DashboardPage() {
  const { data } = useSuspenseQuery(dashboardPage);
  return <DashboardHome {...data} />;
}
