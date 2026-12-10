"use client";

import { useCommitUrlState } from "@/components/graph/use-commit-url-state";
import RowGraphPanel from "@/components/graph/row-graph/RowGraphPanel";
import type { GraphDataDTO } from "@/app/(viewer)/[owner]/[repo]/graph/graph-data";

export interface RepoGraphProps {
  data: GraphDataDTO;
  owner: string;
  repo: string;
}

/**
 * The graph page. The address belongs to the graph here, so the selected commit is
 * its `?c={sha}` parameter (DRAWER-06). The graph in the repo pane keeps its
 * selection to itself, because the address there is the dashboard's.
 */
export default function RepoGraph({ data, owner, repo }: RepoGraphProps) {
  const { activeSha, openCommit, closeCommit } = useCommitUrlState(data.positions);
  return (
    <RowGraphPanel
      data={data}
      owner={owner}
      repo={repo}
      activeSha={activeSha}
      onSelectCommit={openCommit}
      onCloseCommit={closeCommit}
    />
  );
}
