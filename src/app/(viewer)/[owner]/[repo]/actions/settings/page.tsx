import { ActionsSettingsPage } from "@/components/actions/actions-settings-page";
import type { RepoParams } from "../../viewer-page";

export default async function Page({ params }: { params: RepoParams }) {
  const { owner, repo } = await params;
  return <ActionsSettingsPage owner={owner} repo={repo} />;
}
