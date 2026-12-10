import type { ReactNode } from "react";
import { RepoLayout } from "@/components/viewer/repo-layout";

export default async function ViewerLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ owner: string; repo: string }>;
}) {
  const { owner, repo } = await params;
  return (
    <RepoLayout owner={owner} repo={repo}>
      {children}
    </RepoLayout>
  );
}
