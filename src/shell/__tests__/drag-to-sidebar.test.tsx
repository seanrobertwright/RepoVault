import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { drag, layOut } from "./drag";
import { closeShell, fakeApi, installBrowser, openShell, REPO } from "./open-shell";

beforeEach(installBrowser);
afterEach(() => {
  closeShell();
  vi.restoreAllMocks();
});

const CARD = { x: 600, y: 300 };
const TARGET = { x: 100, y: 300 };

/** Opens All Repos, unfolds one sidebar list, and drags the repo onto its only item. */
async function dropOnSidebar(list: "Collections" | "Projects") {
  openShell("/repos");
  const description = await screen.findByText("A busy repo");
  const link = await screen.findByRole("link", { name: new RegExp(`${list} \\(1\\)`) });
  // The button after the link folds the list in and out. It has no name.
  fireEvent.click([...link.closest("li")!.querySelectorAll("button")].at(-1)!);
  const item = document.querySelector("[data-drop-id]")!;
  const card = description.closest("[aria-roledescription=draggable]")!;
  layOut((element) => (element === card ? CARD : element === item ? TARGET : undefined));

  await drag(card, CARD, TARGET);
}

describe("dragging a repo to the sidebar", () => {
  it("adds it to the collection it is dropped on, and updates the sidebar", async () => {
    const saved = vi.fn();
    let repoCount = 0;
    fakeApi({
      "/api/pages/repos": () => Response.json({ repos: [REPO] }),
      "/api/collections": () => Response.json([{ id: "c1", name: "Work", repoCount }]),
      "/api/repos/r1/collections": (init) => {
        saved(init?.method, JSON.parse(String(init?.body)));
        repoCount = 1;
        return Response.json({}, { status: 201 });
      },
    });

    await dropOnSidebar("Collections");

    expect(await screen.findByText("Added busy to Work")).toBeVisible();
    expect(saved).toHaveBeenCalledExactlyOnceWith("POST", { collectionId: "c1" });
    expect(await screen.findByRole("link", { name: /^Work\s*\(1\)$/ })).toBeVisible();
  });

  it("adds it to the project it is dropped on", async () => {
    const saved = vi.fn();
    fakeApi({
      "/api/pages/repos": () => Response.json({ repos: [REPO] }),
      "/api/projects": () => Response.json([{ id: "p1", name: "Site", repoCount: 0 }]),
      "/api/projects/p1/repos": (init) => {
        saved(init?.method, JSON.parse(String(init?.body)));
        return Response.json({}, { status: 201 });
      },
    });

    await dropOnSidebar("Projects");

    expect(await screen.findByText("Added busy to Site")).toBeVisible();
    expect(saved).toHaveBeenCalledExactlyOnceWith("POST", { repoId: "r1", status: "evaluating" });
  });
});
