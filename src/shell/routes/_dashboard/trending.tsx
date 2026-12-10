import { createFileRoute } from "@tanstack/react-router";
import { TrendingPage } from "@/components/trending/trending-page";

export const Route = createFileRoute("/_dashboard/trending")({
  component: TrendingPage,
});
