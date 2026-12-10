import { createFileRoute } from "@tanstack/react-router";
import { UserVaultClient } from "@/components/user-vault/user-vault-client";

export const Route = createFileRoute("/_dashboard/user-vault")({
  component: UserVaultClient,
});
