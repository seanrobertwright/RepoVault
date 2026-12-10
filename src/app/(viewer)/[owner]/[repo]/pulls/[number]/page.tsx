import { notFound } from "next/navigation";
import { PullRequestDetailPage } from "@/components/pulls/pull-request-detail-page";
import { parseItemNumber } from "@/lib/item-number";
import type { RepoAddress } from "@/lib/repo-code-address";

export default async function Page({
  params,
}: {
  params: Promise<RepoAddress & { number: string }>;
}) {
  const { owner, repo, number: text } = await params;
  const number = parseItemNumber(text);
  if (number === null) notFound();
  return <PullRequestDetailPage owner={owner} repo={repo} number={number} />;
}
