import { ActionsSettingsPage } from "@/components/actions/actions-settings-page";

export default async function Page({ params }: { params: Promise<{ owner: string; repo: string }> }) {
  const { owner, repo } = await params;
  return <ActionsSettingsPage owner={owner} repo={repo} />;
}
