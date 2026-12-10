// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { inApp } from "@/__tests__/helpers/in-app";
import { StatsBar } from "./stats-bar";

const baseProps = {
  totalRepos: 129,
  ownedCount: 36,
  starredCount: 44,
  forkedCount: 49,
  languageCount: 13,
  trendingRepoCount: 5,
  forksBehindCount: 0,
  totalForksChecked: 0,
};

afterEach(() => cleanup());

describe("StatsBar summary strip (D-03 / D-05)", () => {
  it("renders the five counts and a ✦ AI matches link to /trending", () => {
    render(<StatsBar {...baseProps} />, { wrapper: inApp() });

    // Five display counts (repos · starred · forked · owned · languages).
    expect(screen.getByText("129")).toBeTruthy();
    expect(screen.getByText("44")).toBeTruthy();
    expect(screen.getByText("49")).toBeTruthy();
    expect(screen.getByText("36")).toBeTruthy();
    expect(screen.getByText("13")).toBeTruthy();

    // AI matches demoted to a right-aligned link to /trending.
    const link = screen.getByRole("link", { name: /AI matches/i });
    expect(link.getAttribute("href")).toBe("/trending");
  });

  it("is display-only: no language <select> and no source-toggle buttons in the strip", () => {
    const { container } = render(<StatsBar {...baseProps} />, { wrapper: inApp() });

    // The language filter and the owned/starred/forked toggles relocate to the
    // search row (Task 2) — the strip renders neither.
    expect(container.querySelector("select")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("uses neutral typography tokens — no per-count category colors (D-05)", () => {
    render(<StatsBar {...baseProps} />, { wrapper: inApp() });

    // The starred count number is neutral foreground (NOT red/--destructive),
    // and its noun is muted-foreground (NOT a saturated accent).
    const number = screen.getByText("44");
    expect(number.className).toContain("text-foreground");

    const noun = screen.getByText("starred");
    expect(noun.className).toContain("text-muted-foreground");
  });

  it("preserves the forks-behind warning (destructive) only when forks are behind", () => {
    const { rerender } = render(
      <StatsBar {...baseProps} forksBehindCount={0} totalForksChecked={0} />,
      { wrapper: inApp() },
    );
    expect(screen.queryByText(/forks behind upstream/i)).toBeNull();

    rerender(
      <StatsBar {...baseProps} forksBehindCount={3} totalForksChecked={49} />,
    );
    const warning = screen.getByText(/3 of 49 forks behind upstream/i);
    expect(warning).toBeTruthy();
    // The genuine warning keeps the destructive treatment.
    expect(warning.className).toContain("text-destructive");
  });
});
