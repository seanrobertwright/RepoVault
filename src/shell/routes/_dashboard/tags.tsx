import { createFileRoute, redirect } from "@tanstack/react-router";

// Tags are managed on the settings page.
export const Route = createFileRoute("/_dashboard/tags")({
  beforeLoad: () => {
    throw redirect({ href: "/settings", replace: true });
  },
});
