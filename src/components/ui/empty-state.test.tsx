// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { GitCompareArrows } from "lucide-react";
import { EmptyState } from "./empty-state";

afterEach(() => cleanup());

describe("EmptyState (D-04)", () => {
  it("renders the title, description, and a primary action that fires its handler", () => {
    const onPrimary = vi.fn();
    render(
      <EmptyState
        icon={GitCompareArrows}
        title="Compare repos side by side"
        description="Stack up to 4 on stars, forks, activity and language."
        primaryAction={{ label: "Add a repo", onClick: onPrimary }}
      />,
    );

    expect(screen.getByText("Compare repos side by side")).toBeTruthy();
    expect(screen.getByText(/Stack up to 4/)).toBeTruthy();

    const primary = screen.getByRole("button", { name: "Add a repo" });
    fireEvent.click(primary);
    expect(onPrimary).toHaveBeenCalledTimes(1);
  });

  it("renders no secondary button when secondaryAction is absent", () => {
    render(
      <EmptyState
        icon={GitCompareArrows}
        title="Title"
        description="Description"
        primaryAction={{ label: "Primary", onClick: () => {} }}
      />,
    );

    // Only the primary action button renders.
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(
      screen.queryByRole("button", { name: "Use last comparison" }),
    ).toBeNull();
  });

  it("renders the secondary action and fires its handler only when provided", () => {
    const onSecondary = vi.fn();
    render(
      <EmptyState
        icon={GitCompareArrows}
        title="Title"
        description="Description"
        primaryAction={{ label: "Primary", onClick: () => {} }}
        secondaryAction={{ label: "Use last comparison", onClick: onSecondary }}
      />,
    );

    expect(screen.getAllByRole("button")).toHaveLength(2);
    const secondary = screen.getByRole("button", {
      name: "Use last comparison",
    });
    fireEvent.click(secondary);
    expect(onSecondary).toHaveBeenCalledTimes(1);
  });
});
