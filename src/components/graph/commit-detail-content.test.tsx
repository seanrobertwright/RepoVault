import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CommitDetailContent } from "./commit-detail-content";

describe("CommitDetailContent", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function renderContent() {
    vi.stubGlobal("fetch", async () => Response.json({}, { status: 404 }));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const content = (sha: string) => (
      <QueryClientProvider client={client}>
        <CommitDetailContent
          owner="octo"
          name="repo"
          sha={sha}
          classification={null}
          aiExplanationsEnabled={false}
          parents={[]}
          onSelectSha={() => {}}
        />
      </QueryClientProvider>
    );
    const view = render(content("a".repeat(40)));
    return { ...view, showCommit: (sha: string) => view.rerender(content(sha)) };
  }

  it("confirms a copied SHA only for the commit it was copied from", () => {
    const { showCommit } = renderContent();

    fireEvent.click(screen.getByRole("button", { name: "Copy SHA" }));
    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();

    showCommit("b".repeat(40));
    expect(screen.getByRole("button", { name: "Copy SHA" })).toBeInTheDocument();
  });

  it("keeps a confirmation for its full time after an earlier copy", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    renderContent();

    fireEvent.click(screen.getByRole("button", { name: "Copy SHA" }));
    act(() => vi.advanceTimersByTime(1000));
    fireEvent.click(screen.getByRole("button", { name: "Copied" }));
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();

    act(() => vi.advanceTimersByTime(500));
    expect(screen.getByRole("button", { name: "Copy SHA" })).toBeInTheDocument();
  });
});
