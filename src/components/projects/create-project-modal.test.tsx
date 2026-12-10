import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CreateProjectModal } from "./create-project-modal";

describe("CreateProjectModal", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows why a project could not be created and starts afresh next time", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ error: "Name is taken" }, { status: 409 }));
    const modal = (open: boolean) => (
      <CreateProjectModal open={open} onClose={() => {}} onCreated={() => {}} />
    );
    const { rerender } = render(modal(true));

    fireEvent.change(screen.getByLabelText(/Name/), { target: { value: "Rewrite" } });
    fireEvent.change(screen.getByLabelText(/Description/), { target: { value: "In Rust" } });
    fireEvent.click(screen.getByRole("button", { name: "Create Project" }));
    await screen.findByText("Name is taken");

    rerender(modal(false));
    rerender(modal(true));
    expect(screen.getByLabelText(/Name/)).toHaveValue("");
    expect(screen.getByLabelText(/Description/)).toHaveValue("");
    expect(screen.queryByText("Name is taken")).toBeNull();
  });
});
