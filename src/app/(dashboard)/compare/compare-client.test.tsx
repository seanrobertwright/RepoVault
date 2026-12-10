import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CompareClient } from "./compare-client";
import type { CompareRepoData } from "./page";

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

  it("saves the repos it shows, not one that an older comparison holds and the user can't have", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      Response.json({ comparison: { id: "saved" } }),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(
      <CompareClient
        allRepos={["a", "b"].map(repo)}
        savedComparisons={[
          {
            id: "older",
            title: "Older comparison",
            repoIds: ["a", "b", "not-ours"],
            repos: [],
            createdAt: "2026-01-01T00:00:00.000Z",
          },
        ]}
        dataAsOf={null}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /History/ }));
    fireEvent.click(screen.getByRole("button", { name: /Older comparison/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).repoIds).toEqual(["a", "b"]);
  });
});
