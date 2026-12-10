import { notFound } from "next/navigation";
import { RunDetailPage } from "@/components/actions/run-detail-page";
import { parseItemNumber } from "@/lib/item-number";
import type { RepoAddress } from "@/lib/repo-code-address";

export default async function Page({
  params,
}: {
  params: Promise<RepoAddress & { runId: string }>;
}) {
  const { owner, repo, runId } = await params;
  if (parseItemNumber(runId) === null) notFound();
  return <RunDetailPage owner={owner} repo={repo} runId={runId} />;
}
