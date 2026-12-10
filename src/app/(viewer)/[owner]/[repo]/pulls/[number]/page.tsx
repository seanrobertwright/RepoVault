import { PullRequestDetailPage } from "@/components/pulls/pull-request-detail-page";

export default async function Page({ params }: { params: Promise<{ owner: string; repo: string; number: string }> }) {
  const { owner, repo, number } = await params;
  return <PullRequestDetailPage owner={owner} repo={repo} number={Number(number)} />;
}
