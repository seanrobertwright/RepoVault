import { createFileRoute, notFound } from "@tanstack/react-router";

// TEMPORARY, until #41 moves the repo's home page. Without it, the tabs would have
// an empty page below them.
export const Route = createFileRoute("/$owner/$repo/")({
  beforeLoad: () => {
    throw notFound();
  },
});
