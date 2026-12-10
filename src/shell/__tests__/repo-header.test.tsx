import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { closeShell, fakeApi, installBrowser, openShell } from "./open-shell";

beforeEach(installBrowser);
afterEach(closeShell);

describe("repo header", () => {
  it("asks for the repo's details again on every visit, so a synced fork is up to date", async () => {
    const details = {
      fullName: "octo/busy",
      openIssuesCount: 4,
      isFork: true,
      parentFullName: "up/busy",
      defaultBranch: "trunk",
      behindBy: 3,
    };
    const api = fakeApi({
      "/api/github/issues": () => Response.json({ items: [], hasMore: false }),
      "/api/github/repo": () => Response.json(details),
      "/api/github/sync-fork": () => {
        details.behindBy = 0;
        details.openIssuesCount = 5;
        return Response.json({});
      },
    });
    const { router } = openShell("/octo/busy/issues");

    fireEvent.click(await screen.findByRole("button", { name: "Sync Fork" }));
    expect(await screen.findByRole("button", { name: "Synced!" })).toBeVisible();

    await act(() => router.navigate({ href: "/" }));
    await waitFor(() => expect(screen.queryByText(/3 commits behind/)).toBeNull());
    await act(() => router.navigate({ href: "/octo/busy/issues" }));

    expect(await screen.findByRole("link", { name: /^Issues ?5$/ })).toBeVisible();
    expect(screen.queryByText(/3 commits behind/)).toBeNull();
    expect(api.count("GET /api/github/repo")).toBe(2);
  });
});
