import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NewReportDialog, type NewReportDialogProps } from "./new-report-dialog";

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      json: async () => ({
        repos: [{ id: "1", owner: "acme", name: "app", fullName: "acme/app" }],
      }),
    })),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const dialog = (props: Partial<NewReportDialogProps> = {}) => (
  <NewReportDialog
    open
    onClose={() => {}}
    onSubmit={() => {}}
    defaultPreset="full"
    {...props}
  />
);

describe("NewReportDialog", () => {
  it("selects the repo it was opened for, and submits it with the chosen preset", async () => {
    const onSubmit = vi.fn();
    render(dialog({ defaultRepoName: "Acme/App", onSubmit }));
    await screen.findByText("Selected:");

    fireEvent.click(screen.getByRole("button", { name: "Next: Select Tests" }));
    fireEvent.click(screen.getByRole("radio", { name: "Custom" }));
    expect(screen.getByRole("radio", { name: "Custom" })).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Run Security Report" }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        repoName: "acme/app",
        repoUrl: "https://github.com/acme/app",
        isExternal: false,
        preset: "custom",
      }),
    );
  });

  it("starts afresh each time it opens", () => {
    const { rerender } = render(dialog());
    const url = () => screen.getByLabelText("External repository URL");
    fireEvent.change(url(), { target: { value: "https://github.com/a/b" } });

    rerender(dialog({ open: false }));
    rerender(dialog());
    expect(url()).toHaveValue("");
  });
});
