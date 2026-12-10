import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useActionsUI } from "@/stores/actions-ui";
import { closeShell, fakeApi, installBrowser, openShell } from "./open-shell";

beforeEach(() => {
  installBrowser();
  // The router reports a page that is missing.
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  closeShell();
  vi.restoreAllMocks();
  useActionsUI.setState(useActionsUI.getInitialState(), true);
});

const run = (id: number, message: string) => ({
  id,
  name: "CI",
  run_number: id,
  status: "completed",
  conclusion: "success",
  event: "push",
  head_branch: "trunk",
  created_at: "2026-12-07T09:30:00Z",
  run_started_at: "2026-12-07T09:30:00Z",
  updated_at: "2026-12-07T09:31:05Z",
  actor: { login: "ada", avatar_url: "/ada.png" },
  head_commit: { message },
});

const actionsApi = (overrides: Parameters<typeof fakeApi>[0] = {}) =>
  fakeApi({
    "/api/github/actions/workflows": () =>
      Response.json({
        workflows: [{ id: 5, name: "Nightly", state: "active", path: ".github/workflows/nightly.yml" }],
      }),
    "/api/github/actions/runs": (_, query) =>
      Response.json({
        workflow_runs:
          query.get("workflow_id") === "5"
            ? [run(70, "Bump versions")]
            : [run(70, "Bump versions"), run(71, "Fix the parser")],
      }),
    "/api/github/actions/runs/71": () => Response.json(run(71, "Fix the parser")),
    "/api/github/actions/runs/71/jobs": () =>
      Response.json({
        jobs: [
          {
            id: 900,
            name: "unit tests",
            status: "completed",
            conclusion: "success",
            started_at: "2026-12-07T09:30:00Z",
            completed_at: "2026-12-07T09:30:42Z",
            steps: [{ name: "Check out", status: "completed", conclusion: "success", number: 1 }],
          },
        ],
      }),
    "/api/github/actions/runs/71/artifacts": () =>
      Response.json({
        artifacts: [
          { id: 33, name: "coverage", size_in_bytes: 3 * 1024 * 1024, expired: false, created_at: "2026-12-07T09:31:00Z" },
        ],
      }),
    "/api/github/actions/jobs/900/logs": (_, query) =>
      Response.json({
        content: query.has("tail") ? "last line" : "first line\nlast line",
        totalLines: 600,
      }),
    ...overrides,
  });

const notFoundPage = () => screen.findByRole("heading", { name: "Page not found" });

describe("Actions pages", () => {
  it("leads from the overview to a run and its job's log, under the repo's tabs", async () => {
    actionsApi();
    openShell("/octo/busy/actions");

    expect(await screen.findByText("Bump versions")).toBeVisible();
    const tabs = within(screen.getByRole("navigation"));
    expect(tabs.getByRole("link", { current: "page" })).toHaveTextContent("Actions");
    expect(await screen.findByRole("link", { name: /Nightly/ })).toHaveAttribute(
      "href",
      "/octo/busy/actions/workflows/5",
    );

    fireEvent.click(screen.getByRole("link", { name: /Fix the parser/ }));
    expect(await screen.findByRole("heading", { name: "Fix the parser" })).toBeVisible();
    expect(screen.getByText("1m 5s")).toBeVisible();
    expect(await screen.findByText("coverage")).toBeVisible();

    fireEvent.click(screen.getByRole("link", { name: /unit tests/ }));
    expect(await screen.findByRole("heading", { name: "unit tests" })).toBeVisible();
    expect(screen.getByText("Check out")).toBeVisible();
    expect(await screen.findByText("last line")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Load full log (600 lines)" }));
    expect(await screen.findByText(/first line/)).toBeVisible();
  });

  it("lists only one workflow's runs on its page", async () => {
    actionsApi();
    openShell("/octo/busy/actions/workflows/5");

    expect(await screen.findByRole("heading", { name: "Workflow Runs" })).toBeVisible();
    expect(await screen.findByText("Bump versions")).toBeVisible();
    expect(screen.queryByText("Fix the parser")).toBeNull();
  });

  it("starts each job's page with only the end of its log", async () => {
    actionsApi({
      "/api/github/actions/runs/71/jobs": () =>
        Response.json({
          jobs: [900, 901].map((id) => ({ id, name: `job ${id}`, status: "completed", conclusion: "success" })),
        }),
      "/api/github/actions/jobs/901/logs": (_, query) =>
        Response.json({ content: query.has("tail") ? "other end" : "all of it", totalLines: 600 }),
    });
    const { router } = openShell("/octo/busy/actions/runs/71/jobs/900");
    fireEvent.click(await screen.findByRole("button", { name: /Load full log/ }));
    await screen.findByText(/first line/);

    await act(() => router.navigate({ href: "/octo/busy/actions/runs/71/jobs/901" }));

    expect(await screen.findByText("other end")).toBeVisible();
  });

  it.each([
    "/octo/busy/actions/workflows/nightly",
    "/octo/busy/actions/runs/latest",
    "/octo/busy/actions/runs/71/jobs/first",
    "/octo/busy/actions/runs/latest/jobs/900",
  ])("shows the not-found page for %s, which no item can have", async (address) => {
    actionsApi();
    openShell(address);

    expect(await notFoundPage()).toBeVisible();
  });

  it.each([
    "/octo/busy/actions/workflows/404",
    "/octo/busy/actions/runs/404",
    "/octo/busy/actions/runs/404/jobs/900",
    "/octo/busy/actions/runs/71/jobs/404",
  ])("shows the not-found page for %s, which GitHub does not have", async (address) => {
    const missing = () => Response.json({ error: "Not Found" }, { status: 404 });
    const api = actionsApi();
    const runs = api.answers["/api/github/actions/runs"];
    api.answers["/api/github/actions/runs"] = (init, query) =>
      query.get("workflow_id") === "404" ? missing() : runs(init, query);
    openShell(address);

    expect(await notFoundPage()).toBeVisible();
  });
});

describe("Actions settings page", () => {
  it("shows the secrets, variables, environments and runners, and adds a secret", async () => {
    const secrets = [{ name: "DEPLOY_KEY", updated_at: "2026-12-07T09:30:00Z" }];
    let sent: unknown;
    actionsApi({
      "/api/github/actions/secrets": (init) => {
        if (init?.method === "PUT") {
          sent = JSON.parse(String(init.body));
          secrets.push({ name: "API_TOKEN", updated_at: "2026-12-08T09:30:00Z" });
        }
        return Response.json({ secrets });
      },
      "/api/github/actions/variables": () =>
        Response.json({ variables: [{ name: "REGION", value: "eu-west" }] }),
      "/api/github/actions/environments": () =>
        Response.json({ environments: [{ id: 1, name: "production" }] }),
      "/api/github/actions/runners": () => Response.json({ runners: [], restricted: true }),
    });
    openShell("/octo/busy/actions/settings");

    expect(await screen.findByRole("heading", { name: "Actions Settings" })).toBeVisible();
    expect(await screen.findByText("DEPLOY_KEY")).toBeVisible();
    expect(await screen.findByText("REGION")).toBeVisible();
    expect(await screen.findByText("production")).toBeVisible();
    expect(
      await screen.findByText("Admin access required to view self-hosted runners"),
    ).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "New secret" }));
    fireEvent.change(screen.getByPlaceholderText("SECRET_NAME"), { target: { value: "API_TOKEN" } });
    fireEvent.change(screen.getByPlaceholderText("Secret value"), { target: { value: "hidden" } });
    fireEvent.click(screen.getByRole("button", { name: "Add secret" }));

    await waitFor(() =>
      expect(sent).toEqual({ owner: "octo", repo: "busy", name: "API_TOKEN", value: "hidden" }),
    );
    expect(await screen.findByText("API_TOKEN")).toBeVisible();
  });
});
