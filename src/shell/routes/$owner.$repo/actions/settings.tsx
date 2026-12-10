import { createFileRoute } from "@tanstack/react-router";
import { ActionsSettingsPage } from "@/components/actions/actions-settings-page";

export const Route = createFileRoute("/$owner/$repo/actions/settings")({
  // A secret typed for one repo is never offered to another.
  remountDeps: ({ params }) => params,
  component: SettingsPage,
});

function SettingsPage() {
  const { owner, repo } = Route.useParams();
  return <ActionsSettingsPage owner={owner} repo={repo} />;
}
