import { RunDetailPage } from "@/components/actions/run-detail-page";

export default async function Page({ params }: { params: Promise<{ owner: string; repo: string; runId: string }> }) {
  const { owner, repo, runId } = await params;
  return <RunDetailPage owner={owner} repo={repo} runId={runId} />;
}
