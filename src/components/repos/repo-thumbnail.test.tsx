import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { RepoThumbnail } from "./repo-thumbnail";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("loads the image once, on the first hover, even when the pointer leaves", async () => {
  const fetchMock = vi.fn(
    (_url: string, init: RequestInit) =>
      new Promise((resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(new DOMException("", "AbortError")));
        setTimeout(() => resolve({ ok: true, json: async () => ({ url: "/preview.png" }) }), 10);
      }),
  );
  vi.stubGlobal("fetch", fetchMock);

  const { rerender } = render(<RepoThumbnail repoId="r1" isHovered={false} />);
  expect(fetchMock).not.toHaveBeenCalled();

  rerender(<RepoThumbnail repoId="r1" isHovered />);
  rerender(<RepoThumbnail repoId="r1" isHovered={false} />);

  expect(await screen.findByAltText("Repository preview")).toHaveAttribute("src", "/preview.png");
  rerender(<RepoThumbnail repoId="r1" isHovered />);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
