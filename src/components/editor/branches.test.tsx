import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { BranchSelector } from "./branch-selector";
import { CommitDialog } from "./commit-dialog";
import { CreateFileDialog } from "./create-file-dialog";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("@/shell/navigation", () => ({ useRouter: () => ({ push, refresh: () => {} }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Answers as `GET /api/github/branches` does, and records what is written. */
function renderWithBranches(children: ReactNode) {
  const written: Record<string, unknown> = {};
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const path = url.split("?")[0];
    if (path === "/api/github/branches") {
      return Response.json({
        items: [
          { name: "trunk", commit: { sha: "c0ffee" } },
          { name: "search", commit: { sha: "decade" } },
        ],
      });
    }
    written[path] = JSON.parse(String(init?.body));
    return Response.json({});
  });
  render(<QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>);
  return written;
}

const REPO = { owner: "octo", repo: "busy" };

describe("branches of the repo in the editor", () => {
  it("offers them in the branch selector", async () => {
    renderWithBranches(<BranchSelector {...REPO} currentBranch="trunk" />);

    fireEvent.click(screen.getByRole("button", { name: "trunk" }));

    expect(await screen.findByRole("button", { name: "search" })).toBeVisible();
  });

  it("starts a commit's new branch where the current one is", async () => {
    const written = renderWithBranches(
      <CommitDialog
        {...REPO}
        branch="trunk"
        filePath="src/app.ts"
        fileName="app.ts"
        content="text"
        sha="f11e"
        onClose={() => {}}
        onSuccess={() => {}}
      />,
    );

    fireEvent.click(screen.getByRole("radio", { name: /Create a new branch and commit/ }));
    fireEvent.change(screen.getByPlaceholderText("patch-1"), { target: { value: "fix" } });
    fireEvent.click(screen.getByRole("button", { name: "Commit changes" }));

    await waitFor(() =>
      expect(written["/api/github/repos/branches"]).toEqual({ ...REPO, branch: "fix", sha: "c0ffee" }),
    );
  });

  it("starts a new file's new branch where the current one is", async () => {
    const written = renderWithBranches(
      <CreateFileDialog {...REPO} branch="trunk" currentPath="src" onClose={() => {}} />,
    );

    fireEvent.change(screen.getByLabelText("File path"), { target: { value: "src/new.ts" } });
    fireEvent.click(screen.getByRole("radio", { name: /Create on a new branch/ }));
    fireEvent.change(screen.getByPlaceholderText("patch-1"), { target: { value: "fix" } });
    fireEvent.click(screen.getByRole("button", { name: "Create file" }));

    await waitFor(() =>
      expect(written["/api/github/repos/branches"]).toEqual({ ...REPO, branch: "fix", sha: "c0ffee" }),
    );
  });
});
