import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { RepoFile } from "@/components/viewer/repo-file";
import { codeHref } from "@/lib/repo-code-address";
import { codeAddress } from "../../code-address";
import { loadPage, repoFilePage } from "../../pages";

export const Route = createFileRoute("/$owner/$repo/blob/$")({
  loader: async ({ context, location, params }) => {
    const { branch, path } = codeAddress(location);
    if (!branch) throw redirect({ to: "/$owner/$repo/tree/$", params: { ...params, _splat: "" }, replace: true });

    const { file } = await loadPage(context.queryClient, repoFilePage(params, branch, path), location);
    if (file.type === "directory") {
      throw redirect({ href: codeHref("tree", { ...params, branch, path }), replace: true });
    }
    return { branch, path };
  },
  // Once per visit. Linking to a line changes the address, but not the file.
  shouldReload: ({ cause }) => cause === "enter",
  component: FilePage,
});

function FilePage() {
  const { owner, repo } = Route.useParams();
  const { branch, path } = Route.useLoaderData();
  const { data } = useSuspenseQuery(repoFilePage({ owner, repo }, branch, path));
  if (data.file.type === "directory") throw notFound();
  return (
    <RepoFile
      owner={owner}
      repo={repo}
      branch={branch}
      path={path}
      file={data.file}
      highlightedHtml={data.highlightedHtml}
    />
  );
}
