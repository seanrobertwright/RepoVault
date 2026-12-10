import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { FileTreeBrowser } from "./FileTreeBrowser";

vi.mock("@/components/editor/branch-selector", () => ({ BranchSelector: () => null }));

describe("FileTreeBrowser", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("opens the folder the user came back from and can leave it", async () => {
    const folders: Record<string, string> = { "": "README.md", src: "main.rs" };
    vi.stubGlobal("fetch", async (url: string) => {
      const path = new URL(url, "http://localhost").searchParams.get("path") ?? "";
      const name = folders[path];
      return Response.json({
        type: "directory",
        items: [{ name, path: path ? `${path}/${name}` : name, type: "file", size: 1 }],
      });
    });
    render(
      <FileTreeBrowser
        repoId="r1" owner="octo" name="hello-world" defaultBranch="main" initialPath="src"
      />,
    );

    expect(await screen.findByText("main.rs")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "hello-world" }));
    expect(await screen.findByText("README.md")).toBeInTheDocument();
  });

  it("opens a file with special characters on GitHub", async () => {
    vi.stubGlobal("fetch", async () =>
      Response.json({
        type: "directory",
        items: [{ name: "a #1?.md", path: "my docs/a #1?.md", type: "file", size: 1 }],
      }),
    );
    const open = vi.fn();
    vi.stubGlobal("open", open);
    render(<FileTreeBrowser repoId="r1" owner="octo" name="hello-world" defaultBranch="main" />);

    fireEvent.click(await screen.findByText("a #1?.md"));
    expect(open).toHaveBeenCalledWith(
      "https://github.com/octo/hello-world/blob/HEAD/my%20docs/a%20%231%3F.md",
      "_blank",
    );
  });
});
