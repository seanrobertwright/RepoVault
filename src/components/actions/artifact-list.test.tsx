import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ArtifactList } from "./artifact-list";

const LIST_URL = "/api/github/actions/runs/5/artifacts?owner=octo&repo=hello";
const DOWNLOAD_URL = "/api/github/actions/artifacts/9?owner=octo&repo=hello";

const artifact = { id: 9, name: "coverage", size_in_bytes: 2048, expired: false, created_at: "2026-01-02T09:10:00Z" };

/** Answers each URL with its response. Any other URL gets a 404, as from a missing route. */
function stubFetch(responses: Record<string, () => Response>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => responses[url]?.() ?? new Response("Not found", { status: 404 })),
  );
}

function renderList() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ArtifactList owner="octo" repo="hello" runId="5" />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("ArtifactList", () => {
  it("downloads an artifact from the signed address that the API gives", async () => {
    stubFetch({
      [LIST_URL]: () => Response.json({ total_count: 1, artifacts: [artifact] }),
      [DOWNLOAD_URL]: () => Response.json({ downloadUrl: "https://storage.test/9.zip?sig=abc" }),
    });
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    renderList();

    fireEvent.click(await screen.findByRole("button", { name: "Download coverage" }));

    await waitFor(() => expect(open).toHaveBeenCalledWith("https://storage.test/9.zip?sig=abc", "_blank", "noopener"));
  });

  it("opens nothing but an https address", async () => {
    stubFetch({
      [LIST_URL]: () => Response.json({ total_count: 1, artifacts: [artifact] }),
      [DOWNLOAD_URL]: () => Response.json({ downloadUrl: "javascript:alert(1)" }),
    });
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    renderList();

    fireEvent.click(await screen.findByRole("button", { name: "Download coverage" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("couldn't be downloaded");
    expect(open).not.toHaveBeenCalled();
  });
});
