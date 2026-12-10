import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CollectionDetailClient } from "@/app/(dashboard)/collections/[id]/collection-detail-client";
import { ProjectDetailClient } from "@/app/(dashboard)/projects/[id]/project-detail-client";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/github-viewer/GitHubViewerPane", () => ({
  GitHubViewerPane: ({ repo }: { repo: { id: string } }) => <output>{repo.id}</output>,
}));

// Another user's entry, as the pages send it.
const repo = {
  id: "entry-of-bob",
  viewerId: "github:acme/gamma",
  name: "gamma",
  owner: "acme",
  fullName: "acme/gamma",
  description: "About gamma",
  language: null,
  stargazersCount: 0,
  url: "https://github.com/acme/gamma",
  topics: null,
};
const info = { name: "Mine", description: null, repoCount: 1, updatedAt: "2026-01-01T00:00:00.000Z" };

describe("another user's entry on a page", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", async () => new Response(null, { status: 404 }));
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const pages: [string, ReactElement][] = [
    [
      "collection",
      <CollectionDetailClient
        key="collection"
        collectionId="mine"
        collection={{ ...info, color: "#00ffff", icon: null }}
        repos={[{ ...repo, forksCount: 0, source: "manual", lastActivityAt: null, latestRelease: null }]}
      />,
    ],
    [
      "project",
      <ProjectDetailClient
        key="project"
        project={{ ...info, id: "mine", isArchived: false }}
        projectRepos={[{ id: "link", repoId: repo.id, status: "using", notes: null, sortOrder: 0, repo }]}
        projectCounts={{}}
      />,
    ],
  ];

  it.each(pages)("opens in the viewer by its GitHub name from a %s", (_name, page) => {
    render(page);
    fireEvent.click(screen.getByText("About gamma"));
    expect(screen.getByText("github:acme/gamma")).toBeInTheDocument();
  });

  it.each(pages)("says so when it can't be put back in a %s", async (_name, page) => {
    render(page);
    fireEvent.click(screen.getByTitle(/^Remove from/));
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    expect(await screen.findByText("Couldn't add acme/gamma back")).toBeInTheDocument();
    expect(screen.queryByText("About gamma")).not.toBeInTheDocument();
  });
});
