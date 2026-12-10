import { IssueListPage } from "@/components/issues/issue-list-page";
import type { RepoParams } from "../viewer-page";

export default async function Page({ params }: { params: RepoParams }) {
  const { owner, repo } = await params;
  return <IssueListPage owner={owner} repo={repo} />;
}
