import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { FileContentPanel } from "./FileContentPanel";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("links to a file with special characters on GitHub, on a branch with a slash", async () => {
  vi.stubGlobal("fetch", async () => Response.json({}, { status: 500 }));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <FileContentPanel
        owner="octo" name="busy" branch="feature/#1" filePath="my docs/100% #?.md" onBack={() => {}}
      />
    </QueryClientProvider>,
  );

  expect(await screen.findByRole("link", { name: "View on GitHub" })).toHaveAttribute(
    "href",
    "https://github.com/octo/busy/blob/feature/%231/my%20docs/100%25%20%23%3F.md",
  );
});
