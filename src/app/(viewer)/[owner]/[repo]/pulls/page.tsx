import { PullRequestListPage } from "@/components/pulls/pull-request-list-page";

export default async function Page({ params }: { params: Promise<{ owner: string; repo: string }> }) {
  const { owner, repo } = await params;
  return <PullRequestListPage owner={owner} repo={repo} />;
}
