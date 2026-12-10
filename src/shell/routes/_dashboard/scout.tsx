import { createFileRoute } from "@tanstack/react-router";
import { ScoutChat } from "@/components/scout/scout-chat";

export const Route = createFileRoute("/_dashboard/scout")({
  component: ScoutChat,
});
