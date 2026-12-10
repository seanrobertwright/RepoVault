import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CommitDetailContent } from "./commit-detail-content";

describe("CommitDetailContent", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("confirms a copied SHA only for the commit it was copied from", () => {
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
    const { rerender } = render(content("a".repeat(40)));

    fireEvent.click(screen.getByRole("button", { name: "Copy SHA" }));
    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();

    rerender(content("b".repeat(40)));
    expect(screen.getByRole("button", { name: "Copy SHA" })).toBeInTheDocument();
  });
});
