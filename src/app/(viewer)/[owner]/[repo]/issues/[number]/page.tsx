import { IssueDetailPage } from "@/components/issues/issue-detail-page";

export default async function Page({ params }: { params: Promise<{ owner: string; repo: string; number: string }> }) {
  const { owner, repo, number } = await params;
  return <IssueDetailPage owner={owner} repo={repo} number={Number(number)} />;
}
