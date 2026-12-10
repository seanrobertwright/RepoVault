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
});
