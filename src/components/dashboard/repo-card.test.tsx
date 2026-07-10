// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { RepoCard, type RepoCardData } from "./repo-card";

const baseRepo: RepoCardData = {
  id: "1",
  name: "repo-name",
  owner: "octocat",
  fullName: "octocat/repo-name",
  description: "A reasonably long description that should be clamped to two lines on the card.",
  language: "TypeScript",
  stargazersCount: 1234,
  forksCount: 56,
  source: "star",
  isFork: false,
  parentFullName: null,
  behindBy: null,
  aheadBy: null,
  forkCheckedAt: null,
  forkStalenessThreshold: 10,
  lastActivityAt: new Date("2026-07-01T00:00:00Z").toISOString(),
  latestRelease: null,
  url: "https://github.com/octocat/repo-name",
  tags: [],
};

function renderCard(overrides: Partial<RepoCardData> = {}) {
  return render(
    <RepoCard repo={{ ...baseRepo, ...overrides }} onViewerOpen={vi.fn()} />,
  );
}

afterEach(() => cleanup());

describe("RepoCard D-06 — equal-height layout", () => {
  it("renders a muted-italic 'No description' placeholder when description is empty", () => {
    renderCard({ description: null });

    const placeholder = screen.getByText("No description");
    expect(placeholder.className).toContain("italic");
    expect(placeholder.className).toMatch(/text-muted-foreground/);
  });

  it("clamps a present description to two lines (line-clamp-2)", () => {
    renderCard();

    const desc = screen.getByText(/A reasonably long description/);
    expect(desc.className).toContain("line-clamp-2");
    // The real description is NOT the italic fallback treatment.
    expect(desc.className).not.toContain("italic");
  });

  it("caps tags at three chips plus a '+N' chip in a single non-wrapping row", () => {
    const { container } = renderCard({
      tags: [
        { id: "a", name: "alpha", color: "#ff0000" },
        { id: "b", name: "bravo", color: "#00ff00" },
        { id: "c", name: "charlie", color: "#0000ff" },
        { id: "d", name: "delta", color: "#ffff00" },
        { id: "e", name: "echo", color: "#ff00ff" },
      ],
    });

    // Exactly the first three tag names render; the 4th/5th do not.
    expect(screen.getByText("alpha")).toBeTruthy();
    expect(screen.getByText("bravo")).toBeTruthy();
    expect(screen.getByText("charlie")).toBeTruthy();
    expect(screen.queryByText("delta")).toBeNull();
    expect(screen.queryByText("echo")).toBeNull();

    // Overflow indicator for the remaining two tags.
    expect(screen.getByText("+2")).toBeTruthy();

    // The tags container is a single non-wrapping row (no flex-wrap).
    const tagsRow = screen.getByText("alpha").parentElement!;
    expect(tagsRow.className).toContain("flex-nowrap");
    expect(tagsRow.className).not.toContain("flex-wrap");
  });

  it("pins the stats footer to the bottom (mt-auto) inside a flex-col h-full card", () => {
    const { container } = renderCard();

    // The stats/footer row is bottom-pinned via mt-auto.
    const footer = container.querySelector(".mt-auto");
    expect(footer).not.toBeNull();
    expect(footer!.className).toContain("border-t");

    // The card content column is a flex column that fills the card height.
    const column = container.querySelector(".flex.flex-col");
    expect(column).not.toBeNull();
    expect(column!.className).toContain("h-full");
  });
});

describe("RepoCard D-01 — glow / drop-shadow removal", () => {
  it("drops the standing box-glow but keeps the subtle hover glow", () => {
    const { container } = renderCard();
    const root = container.firstElementChild!;

    // No standing glow at rest...
    expect(root.className).not.toContain("shadow-[var(--glow-muted)]");
    // ...but the hover glow remains.
    expect(root.className).toContain("hover:shadow-[var(--glow)]");
  });

  it("carries no drop-shadow-* utilities on any body text or icon", () => {
    const { container } = renderCard();
    const dropShadowed = container.querySelectorAll('[class*="drop-shadow"]');
    expect(dropShadowed.length).toBe(0);
  });
});

describe("RepoCard D-05 — neutral category colors (warning/success preserved)", () => {
  it("renders the Star and Fork stat icons with a neutral treatment", () => {
    const { container } = renderCard();
    const footer = container.querySelector(".mt-auto")!;

    const star = footer.querySelector(".lucide-star");
    expect(star).not.toBeNull();
    expect(star!.getAttribute("class")).toContain("text-muted-foreground");
    expect(star!.getAttribute("class")).not.toContain("text-destructive");

    const fork = footer.querySelector(".lucide-git-fork");
    expect(fork).not.toBeNull();
    expect(fork!.getAttribute("class")).toContain("text-muted-foreground");
    expect(fork!.getAttribute("class")).not.toContain("text-ring");
  });

  it("preserves the destructive forks-behind warning when a fork is stale", () => {
    renderCard({
      isFork: true,
      forkCheckedAt: new Date("2026-07-05T00:00:00Z").toISOString(),
      behindBy: 20,
      forkStalenessThreshold: 10,
    });

    const behind = screen.getByText("20 behind");
    expect(behind.closest(".text-destructive")).not.toBeNull();
  });

  it("preserves the green 'Up to date' success indicator", () => {
    renderCard({
      isFork: true,
      forkCheckedAt: new Date("2026-07-05T00:00:00Z").toISOString(),
      behindBy: 0,
    });

    const upToDate = screen.getByText("Up to date");
    expect(upToDate.closest(".text-green-500")).not.toBeNull();
  });
});
