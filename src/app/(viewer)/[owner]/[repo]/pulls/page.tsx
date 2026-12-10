import { PullRequestListPage } from "@/components/pulls/pull-request-list-page";
import type { RepoParams } from "../viewer-page";

export default async function Page({ params }: { params: RepoParams }) {
  const { owner, repo } = await params;
  return <PullRequestListPage owner={owner} repo={repo} />;
}
