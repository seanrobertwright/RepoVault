import { NewIssuePage } from "@/components/issues/new-issue-page";
import type { RepoParams } from "../../viewer-page";

export default async function Page({ params }: { params: RepoParams }) {
  const { owner, repo } = await params;
  return <NewIssuePage owner={owner} repo={repo} />;
}
