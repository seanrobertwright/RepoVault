import { createFileRoute, Outlet } from "@tanstack/react-router";
import { RepoLayout } from "@/components/viewer/repo-layout";

export const Route = createFileRoute("/$owner/$repo")({
  component: ViewerLayout,
});

function ViewerLayout() {
  const { owner, repo } = Route.useParams();
  return (
    <RepoLayout owner={owner} repo={repo}>
      <Outlet />
    </RepoLayout>
  );
}
