import { ActionsPage } from "@/components/actions/actions-page";
import type { RepoParams } from "../viewer-page";

export default async function Page({ params }: { params: RepoParams }) {
  const { owner, repo } = await params;
  return <ActionsPage owner={owner} repo={repo} />;
}
