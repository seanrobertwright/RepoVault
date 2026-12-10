import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { RepoTree } from "@/components/viewer/repo-tree";
import { repoDetailsQuery } from "@/hooks/use-repo-details";
import { repoTreeQuery, type RepoTreeData } from "@/hooks/use-repo-tree";
import { codeAddress } from "../../code-address";
import { loadPage } from "../../pages";

export const Route = createFileRoute("/$owner/$repo/tree/$")({
  loader: async ({ context, location, params: { owner, repo } }) => {
    const address = codeAddress(location);
    const branch =
      address.branch ||
      (await loadPage(context.queryClient, repoDetailsQuery(owner, repo), location)).defaultBranch ||
      "main";

    const isMissing = ({ tree, truncated }: RepoTreeData) =>
      address.path !== "" &&
      !truncated &&
      !tree.some(({ type, path }) => type === "tree" && path === address.path);

    const files = repoTreeQuery(owner, repo, branch);
    const cached = context.queryClient.getQueryData(files.queryKey);
    // The folder can be newer than the cached list, so only a fresh one proves it is missing.
    const query = cached && isMissing(cached) ? { ...files, staleTime: 0 } : files;
    if (isMissing(await loadPage(context.queryClient, query, location))) throw notFound();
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
