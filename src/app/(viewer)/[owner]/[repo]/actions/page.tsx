import { ActionsPage } from "@/components/actions/actions-page";

export default async function Page({ params }: { params: Promise<{ owner: string; repo: string }> }) {
  const { owner, repo } = await params;
  return <ActionsPage owner={owner} repo={repo} />;
}
