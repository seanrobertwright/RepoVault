import { createFileRoute } from "@tanstack/react-router";
import { PrivacyPage } from "@/components/about/privacy-page";

export const Route = createFileRoute("/_dashboard/privacy")({
  component: PrivacyPage,
});
