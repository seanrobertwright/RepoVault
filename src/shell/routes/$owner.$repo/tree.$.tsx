import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { RepoTree } from "@/components/viewer/repo-tree";
import { repoDetailsQuery } from "@/hooks/use-repo-details";
import { repoTreeQuery } from "@/hooks/use-repo-tree";
import { codeAddress } from "../../code-address";
import { loadPage } from "../../pages";

export const Route = createFileRoute("/$owner/$repo/tree/$")({
  loader: async ({ context, location, params: { owner, repo } }) => {
    const address = codeAddress(location);
    const branch =
      address.branch ||
      (await loadPage(context.queryClient, repoDetailsQuery(owner, repo), location)).defaultBranch ||
      "main";

    const { tree, truncated } = await loadPage(
      context.queryClient,
      repoTreeQuery(owner, repo, branch),
      location,
    );
    const isFolder = tree.some(({ type, path }) => type === "tree" && path === address.path);
    if (address.path && !isFolder && !truncated) throw notFound();
    return { branch, path: address.path };
  },
  component: FileTreePage,
});

function FileTreePage() {
  const { owner, repo } = Route.useParams();
  const { branch, path } = Route.useLoaderData();
  const { data } = useSuspenseQuery(repoTreeQuery(owner, repo, branch));
  return <RepoTree owner={owner} repo={repo} branch={branch} path={path} {...data} />;
}
