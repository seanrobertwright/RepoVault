import { createFileRoute, redirect } from "@tanstack/react-router";

// The address of a page that no longer exists.
export const Route = createFileRoute("/terminal")({
  beforeLoad: () => {
    throw redirect({ to: "/", search: true, hash: true, replace: true });
  },
});
