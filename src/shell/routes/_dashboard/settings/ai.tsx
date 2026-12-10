import { createFileRoute } from "@tanstack/react-router";
import { AISettingsPage } from "@/components/ai/ai-settings-page";

export const Route = createFileRoute("/_dashboard/settings/ai")({
  component: AISettingsPage,
});
