import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RunDetail } from "./run-detail";

const RUN_URL = "/api/github/actions/runs/5?owner=octo&repo=hello";
const JOBS_URL = "/api/github/actions/runs/5/jobs?owner=octo&repo=hello";
const LOG_URL = "/api/github/actions/jobs/12/logs?owner=octo&repo=hello";
const AI_URL = "/api/ai/chat";

const job = (id: number, conclusion: string) => ({ id, name: `job-${id}`, status: "completed", conclusion });
const jobs = [job(11, "success"), job(12, "failure"), job(13, "failure")];

/** Answers each URL with its response. Any other URL gets a 404, as from a missing route. */
function stubFetch(responses: Record<string, () => Response>) {
  const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
    async (url) => responses[url]?.() ?? new Response("Not found", { status: 404 }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const failedRun = () =>
  Response.json({ id: 5, name: "CI", run_number: 1, status: "completed", conclusion: "failure" });

function renderRun() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RunDetail owner="octo" repo="hello" runId="5" />
    </QueryClientProvider>,
  );
}

const loadButton = () => screen.findByRole("button", { name: "Load logs & analyze" });
const analyzeButton = () => screen.findByRole("button", { name: "Analyze Failure" });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("RunDetail failure analysis", () => {
  it("loads the first failed job's log and sends its text to be analysed", async () => {
    const fetchMock = stubFetch({
      [RUN_URL]: failedRun,
      [JOBS_URL]: () => Response.json({ jobs }),
      [LOG_URL]: () => Response.json({ content: "npm test\nexpected 1 to be 2", totalLines: 2 }),
      [AI_URL]: () => Response.json({ content: "An assertion failed." }),
    });
    renderRun();

    fireEvent.click(await loadButton());
    fireEvent.click(await analyzeButton());

    expect(await screen.findByText("An assertion failed.")).toBeInTheDocument();
    const urls = fetchMock.mock.calls.map(([url]) => url);
    expect(urls.filter((url) => url.includes("/logs"))).toEqual([LOG_URL]);
    const analysis = fetchMock.mock.calls.find(([url]) => url === AI_URL);
    expect(JSON.parse(String(analysis?.[1]?.body)).messages[1].content).toContain(
      "npm test\nexpected 1 to be 2",
    );
  });

  it("says the log couldn't be loaded, offers no analysis, and loads it on a retry", async () => {
    let log = () => Response.json({ error: "Couldn't download the job log" }, { status: 502 });
    stubFetch({
      [RUN_URL]: failedRun,
      [JOBS_URL]: () => Response.json({ jobs }),
      [LOG_URL]: () => log(),
    });
    renderRun();

    fireEvent.click(await loadButton());
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load the failed job's log.");
    expect(screen.queryByRole("button", { name: "Analyze Failure" })).not.toBeInTheDocument();

    log = () => Response.json({ content: "expected 1 to be 2", totalLines: 1 });
    fireEvent.click(await loadButton());
    expect(await analyzeButton()).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("says when no job failed, offers no analysis, and checks the jobs again on a retry", async () => {
    let currentJobs = [job(11, "success")];
    stubFetch({
      [RUN_URL]: failedRun,
      [JOBS_URL]: () => Response.json({ jobs: currentJobs }),
      [LOG_URL]: () => Response.json({ content: "expected 1 to be 2", totalLines: 1 }),
    });
    renderRun();

    fireEvent.click(await loadButton());
    expect(await screen.findByRole("alert")).toHaveTextContent("No failed job found in this run.");
    expect(screen.queryByRole("button", { name: "Analyze Failure" })).not.toBeInTheDocument();

    currentJobs = jobs;
    fireEvent.click(await loadButton());
    expect(await analyzeButton()).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
