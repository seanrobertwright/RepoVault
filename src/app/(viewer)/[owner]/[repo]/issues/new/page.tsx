import { NewIssuePage } from "@/components/issues/new-issue-page";

export default async function Page({ params }: { params: Promise<{ owner: string; repo: string }> }) {
  const { owner, repo } = await params;
  return <NewIssuePage owner={owner} repo={repo} />;
}
