import { createFileRoute } from "@tanstack/react-router";
import { InstanceSettingsPage } from "@/components/settings/instance-settings-page";

export const Route = createFileRoute("/_dashboard/settings/instance")({
  component: InstanceSettingsPage,
});
