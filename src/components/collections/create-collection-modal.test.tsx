import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CreateCollectionModal } from "./create-collection-modal";

afterEach(cleanup);

describe("CreateCollectionModal", () => {
  it("submits the chosen name, colour and icon, and starts afresh next time", () => {
    const onSubmit = vi.fn();
    const modal = (open: boolean) => (
      <CreateCollectionModal open={open} onClose={() => {}} onSubmit={onSubmit} />
    );
    const { rerender } = render(modal(true));

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: " Tools " } });
    fireEvent.click(screen.getByRole("radio", { name: "Color #ff2d95" }));
    fireEvent.click(screen.getByRole("radio", { name: "🚀" }));
    fireEvent.click(screen.getByRole("button", { name: "Create Collection" }));
    expect(onSubmit).toHaveBeenCalledWith({
      name: "Tools",
      description: "",
      color: "#ff2d95",
      icon: "🚀",
    });

    rerender(modal(false));
    rerender(modal(true));
    expect(screen.getByLabelText("Name")).toHaveValue("");
    expect(screen.getByRole("radio", { name: "Color #00f0ff" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "No icon" })).toBeChecked();
  });
});
