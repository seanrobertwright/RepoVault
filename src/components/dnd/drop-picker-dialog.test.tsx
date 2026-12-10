import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ToastProvider } from "@/components/ui/toast";
import { DropPickerDialog } from "./drop-picker-dialog";

const context = vi.hoisted(() => ({ pendingDrop: null as unknown, clearPendingDrop: () => {} }));
vi.mock("./drag-drop-provider", () => ({ useDragDropContext: () => context }));

const dialog = (type: "collection" | "project" | null) => {
  context.pendingDrop = type && { repo: { repoId: "r1", name: "hello-world" }, target: { type } };
  return (
    <ToastProvider>
      <DropPickerDialog />
    </ToastProvider>
  );
};

describe("DropPickerDialog", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("lists what the repo can be added to and starts afresh next time", async () => {
    vi.stubGlobal("fetch", async (url: string) =>
      Response.json(
        url === "/api/collections"
          ? [{ id: "c1", name: "Tools" }, { id: "c2", name: "Games" }]
          : { projects: [{ id: "p1", name: "Rewrite" }] },
      ),
    );
    const { rerender } = render(dialog(null));
    expect(screen.queryByPlaceholderText("Search collections...")).toBeNull();

    rerender(dialog("collection"));
    await screen.findByRole("button", { name: "Tools" });
    fireEvent.change(screen.getByPlaceholderText("Search collections..."), {
      target: { value: "game" },
    });
    expect(screen.queryByRole("button", { name: "Tools" })).toBeNull();
    expect(screen.getByRole("button", { name: "Games" })).toBeInTheDocument();

    rerender(dialog(null));
    rerender(dialog("project"));
    await screen.findByRole("button", { name: "Rewrite" });
    expect(screen.getByPlaceholderText("Search projects...")).toHaveValue("");
  });

  it("leaves no timer behind when it closes at once", () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", () => new Promise(() => {}));
    const { rerender } = render(dialog("collection"));
    rerender(dialog(null));
    expect(vi.getTimerCount()).toBe(0);
  });
});
