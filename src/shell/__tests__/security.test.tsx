import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { address, closeShell, fakeApi, installBrowser, openShell } from "./open-shell";

beforeEach(installBrowser);
afterEach(() => {
  closeShell();
  vi.restoreAllMocks();
});

const report = (id: string, repoName: string) => ({
  id,
  repoName,
  repoUrl: `https://github.com/${repoName}`,
  isExternal: false,
  preset: "full",
  selectedTests: "[]",
  status: "completed",
  score: 84,
  grade: "warning",
  topConcern: null,
  severityCounts: null,
  testsPassed: 9,
  testsFailed: 1,
  totalTests: 10,
  completedTests: 10,
  reviewedScore: null,
  reviewedGrade: null,
  reviewedAt: null,
  reviewNotes: null,
  createdAt: "2026-12-07T09:30:00.000Z",
  findings: "[]",
});
const ALPHA = report("alpha", "acme/alpha");
const BETA = report("beta", "acme/beta");

const reportsApi = (overrides: Parameters<typeof fakeApi>[0] = {}) =>
  fakeApi({
    "/api/security/reports": () => Response.json([ALPHA, BETA]),
    "/api/security/reports/alpha": () => Response.json(ALPHA),
    "/api/security/reports/beta": () => Response.json(BETA),
    ...overrides,
  });

describe("security reports", () => {
  it("opens a report from the list, and goes back to the list", async () => {
    reportsApi();
    openShell("/security");
    fireEvent.click(await screen.findByRole("link", { name: /acme\/alpha/ }));

    expect(await screen.findByRole("heading", { name: "acme/alpha" })).toBeVisible();
    expect(address()).toBe("/security/reports/alpha");

    fireEvent.click(screen.getByRole("link", { name: "Back to reports" }));

    expect(await screen.findByRole("heading", { name: "Security Reports" })).toBeVisible();
    expect(address()).toBe("/security");
  });

  it("opens the new-report dialog for the repo in the address, then drops it from the address", async () => {
    reportsApi({
      "/api/repos": () =>
        Response.json({ repos: [{ id: "1", owner: "acme", name: "app", fullName: "acme/app" }] }),
    });
    openShell("/security?newReport=acme%2Fapp");

    expect(await screen.findByText("Selected:")).toBeVisible();
    await waitFor(() => expect(address()).toBe("/security"));
    expect(screen.getByText("Selected:")).toBeVisible();
  });
});

describe("a security report", () => {
  it.each([
    ["PDF", "pdf"],
    ["DOCX", "docx"],
    ["Markdown", "md"],
  ])("downloads as %s", async (label, format) => {
    const api = reportsApi({
      "/api/security/reports/alpha/export": () => new Response(`the ${format} file`),
    });
    const saved: { name: string; file: Blob }[] = [];
    let file!: Blob;
    vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
      file = blob as Blob;
      return "blob:export";
    });
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      if (this.href === "blob:export") saved.push({ name: this.download, file });
    });
    openShell("/security/reports/alpha");

    fireEvent.click(await screen.findByRole("button", { name: "Export" }));
    fireEvent.click(screen.getByText(label));

    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0].name).toBe(`acme-alpha-security-report.${format}`);
    expect(await saved[0].file.text()).toBe(`the ${format} file`);
    expect(api.sent("GET /api/security/reports/alpha/export")[0].query.get("format")).toBe(format);
  });

  it("goes back to the list once it is deleted", async () => {
    const api = reportsApi();
    openShell("/security/reports/alpha");
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    api.answers["/api/security/reports/alpha"] = () => Response.json({ success: true });
    api.answers["/api/security/reports"] = () => Response.json([BETA]);

    fireEvent.click(screen.getByRole("button", { name: "Delete Report" }));

    expect(await screen.findByRole("link", { name: /acme\/beta/ })).toBeVisible();
    expect(address()).toBe("/security");
    expect(api.count("DELETE /api/security/reports/alpha")).toBe(1);
  });

  it("does not carry sign-off notes over to another report", async () => {
    reportsApi();
    const { router } = openShell("/security/reports/beta");
    await screen.findByRole("heading", { name: "acme/beta" });
    await act(() => router.navigate({ href: "/security/reports/alpha" }));
    fireEvent.click(await screen.findByRole("button", { name: "Sign Off on Report" }));
    fireEvent.change(screen.getByLabelText("Sign-off notes"), { target: { value: "Alpha is fine" } });

    await act(() => router.navigate({ href: "/security/reports/beta" }));

    expect(await screen.findByRole("heading", { name: "acme/beta" })).toBeVisible();
    expect(screen.queryByLabelText("Sign-off notes")).toBeNull();
  });
});
