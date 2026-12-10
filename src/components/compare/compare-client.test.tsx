import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { CompareClient } from "./compare-client";
import type { CompareRepoData } from "./types";

const search = vi.hoisted(() => ({ params: new URLSearchParams() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => search.params }));
vi.mock("@/components/compare/repo-selector", () => ({
  RepoSelector: ({ selectedRepoIds }: { selectedRepoIds: string[] }) => (
    <output>{selectedRepoIds.join(" ")}</output>
  ),
}));
vi.mock("@/components/compare/comparison-table", () => ({ ComparisonTable: () => null }));
vi.mock("@/components/compare/comparison-charts", () => ({ ComparisonCharts: () => null }));
vi.mock("@/components/compare/activity-timeline", () => ({ ActivityTimeline: () => null }));

const repo = (id: string) => ({ id, name: id, owner: "octo", fullName: `octo/${id}` }) as CompareRepoData;

describe("CompareClient", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", async () => Response.json({ ...repo("new"), id: "github:octo/new" }));
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    search.params = new URLSearchParams();
  });

  const page = (props: { addRepo?: string; addRepoExistingId?: string } = {}) => (
    <CompareClient
      allRepos={["a", "b", "c", "d", "e"].map(repo)}
      savedComparisons={[]}
      dataAsOf={null}
      {...props}
    />
  );

  it("selects a saved repo named in the link, next to the ones already there", () => {
    search.params = new URLSearchParams("repos=b,missing");
    const { rerender } = render(page());
    expect(screen.getByRole("status")).toHaveTextContent("b");

    rerender(page({ addRepo: "octo/a", addRepoExistingId: "a" }));
    expect(screen.getByRole("status")).toHaveTextContent("b a");
  });

  it("keeps at most four repos selected", () => {
    search.params = new URLSearchParams("repos=b,c,d,e");
    render(page({ addRepo: "octo/a", addRepoExistingId: "a" }));
    expect(screen.getByRole("status")).toHaveTextContent("b c d e");
  });

  it("fetches a repo that is not saved, then selects it", async () => {
    render(page({ addRepo: "octo/new" }));
    expect(await screen.findByText("github:octo/new")).toBeInTheDocument();
  });
});
