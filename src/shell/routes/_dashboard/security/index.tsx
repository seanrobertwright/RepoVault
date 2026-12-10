import { createFileRoute } from "@tanstack/react-router";
import { SecurityReportsClient } from "@/components/security/security-reports-client";

export const Route = createFileRoute("/_dashboard/security/")({
  component: SecurityReportsClient,
});
