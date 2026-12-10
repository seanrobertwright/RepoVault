import { IssueListPage } from "@/components/issues/issue-list-page";

export default async function Page({ params }: { params: Promise<{ owner: string; repo: string }> }) {
  const { owner, repo } = await params;
  return <IssueListPage owner={owner} repo={repo} />;
}
