import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/shell/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { ReportDetailClient } from "./report-detail-client";

const TIME = "2026-06-01T12:00:00.000Z";
const URL = "/api/security/reports/report-1";

/** What the fake server has saved, and how it answers the next requests. */
let report: Record<string, unknown>;
let sent: Array<{ url: string; body: unknown }>;
let answerReport: () => Response | Promise<Response>;
let answerChange: (url: string, body: Record<string, string>) => Response | Promise<Response>;
let client: QueryClient;

const findings = () => JSON.parse(report.findings as string);

beforeEach(() => {
  const finding = { testId: "secrets", testName: "Secrets Detection", severity: "high" };
  report = {
    id: "report-1",
    repoName: "acme/alpha",
    repoUrl: "https://github.com/acme/alpha",
    preset: "full",
    selectedTests: "[]",
    status: "completed",
    score: 84,
    grade: "warning",
    totalTests: 1,
    reviewedScore: null,
    reviewedGrade: null,
    reviewedAt: null,
    reviewNotes: null,
    createdAt: TIME,
    findings: JSON.stringify([
      { ...finding, message: "API key in a.ts" },
      { ...finding, message: "API key in b.ts", status: "dismissed", reviewNote: "A test key", dismissedFrom: "auto" },
    ]),
  };
  sent = [];
  answerReport = () => Response.json(report);
  // Saves the change as the API does, and answers with a score that only the server could know.
  answerChange = (url, body) => {
    if (url.endsWith("/sign-off")) {
      const signOff = { reviewedAt: TIME, reviewNotes: body.notes || null };
      Object.assign(report, signOff);
      return Response.json(signOff);
    }
    const index = Number(url.split("/").at(-1));
    const all = findings();
    all[index] = { ...all[index], ...body, reviewedAt: TIME, dismissedFrom: undefined };
    Object.assign(report, { findings: JSON.stringify(all), reviewedScore: 91, reviewedGrade: "healthy" });
    return Response.json({ finding: findings()[index], reviewedScore: 91, reviewedGrade: "healthy" });
  };
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (!init?.method) return answerReport();
    const body = JSON.parse(String(init.body));
    sent.push({ url, body });
    return answerChange(url, body);
  });
  // Like the app's client, it doesn't fetch again by itself.
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function openPage() {
  const page = render(
    <QueryClientProvider client={client}>
      <ReportDetailClient reportId="report-1" />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: /Secrets Detection/ }));
  return page;
}

const statusMenu = (index: number) => screen.getAllByRole("button", { name: /^Review status:/ })[index];
const noteButton = (index: number) => screen.getAllByRole("button", { name: /^(Add|Edit) note$/ })[index];
const noteBox = () => screen.getByRole("textbox", { name: "Note on this finding" });
const type = (box: HTMLElement, value: string) => fireEvent.change(box, { target: { value } });

async function choose(index: number, status: string) {
  fireEvent.keyDown(statusMenu(index), { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitemradio", { name: status }));
  await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
}

const refuse = () => Response.json({ error: "The server said no" }, { status: 500 });
const loseConnection = () => Promise.reject(new TypeError("Failed to fetch"));

describe("reviewing a finding", () => {
  it("shows the new status and reviewed score after a change", async () => {
    await openPage();
    await choose(0, "Acknowledged");

    await waitFor(() => expect(statusMenu(0)).toHaveTextContent("Acknowledged"));
    expect(screen.getByText("Scanner: 84 | Reviewed: 91 (1 dismissed)")).toBeInTheDocument();
    expect(sent).toEqual([{ url: `${URL}/findings/0`, body: { status: "acknowledged", reviewNote: "" } }]);
  });

  it("asks for a note before it dismisses a finding", async () => {
    await openPage();
    await choose(0, "Dismissed");
    expect(sent).toEqual([]);

    type(noteBox(), "Our own registry");
    fireEvent.click(screen.getByRole("button", { name: "Save Note" }));

    expect(await screen.findByText("Note: Our own registry")).toBeInTheDocument();
    expect(statusMenu(0)).toHaveTextContent("Dismissed");
    expect(sent).toEqual([
      { url: `${URL}/findings/0`, body: { status: "dismissed", reviewNote: "Our own registry" } },
    ]);
  });

  it("doesn't dismiss a finding after the user cancels the note", async () => {
    await openPage();
    await choose(0, "Dismissed");
    type(noteBox(), "Never mind");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(noteButton(0));
    expect(noteBox()).toHaveValue("");
    type(noteBox(), "Look at this later");
    fireEvent.click(screen.getByRole("button", { name: "Save Note" }));

    await screen.findByText("Note: Look at this later");
    expect(sent.map(({ body }) => body)).toEqual([{ status: "acknowledged", reviewNote: "Look at this later" }]);
  });

  it("reopens a finding that was dismissed automatically", async () => {
    await openPage();
    expect(screen.getByText(/^Auto-dismissed/)).toBeInTheDocument();
    await choose(1, "Open");

    await waitFor(() => expect(statusMenu(1)).toHaveTextContent("Open"));
    expect(screen.queryByText(/^Auto-dismissed/)).not.toBeInTheDocument();
  });

  it("removes a note", async () => {
    Object.assign(report, {
      findings: JSON.stringify([{ ...findings()[0], status: "acknowledged", reviewNote: "Seen" }]),
    });
    await openPage();
    fireEvent.click(noteButton(0));
    type(noteBox(), "");
    fireEvent.click(screen.getByRole("button", { name: "Save Note" }));

    await waitFor(() => expect(noteButton(0)).toHaveAccessibleName("Add note"));
    expect(sent.map(({ body }) => body)).toEqual([{ status: "acknowledged", reviewNote: "" }]);
  });

  it("still shows the change when the user leaves the page and comes back", async () => {
    const page = await openPage();
    await choose(0, "Acknowledged");
    await waitFor(() => expect(statusMenu(0)).toHaveTextContent("Acknowledged"));
    page.unmount();

    await openPage();
    expect(statusMenu(0)).toHaveTextContent("Acknowledged");
  });

  it("shows the latest score when the answers to two changes arrive in the wrong order", async () => {
    const save = answerChange;
    let answerFirst = () => {};
    answerChange = async (url, body) => {
      const answer = save(url, body);
      if (url.endsWith("/findings/0")) await new Promise<void>((done) => (answerFirst = done));
      // The second change leaves a better score than the first one's answer says.
      else Object.assign(report, { reviewedScore: 97 });
      return answer;
    };
    await openPage();
    await choose(0, "Acknowledged");
    await choose(1, "Open");
    await waitFor(() => expect(statusMenu(1)).toHaveTextContent("Open"));
    answerFirst();

    await waitFor(() => expect(statusMenu(0)).toHaveTextContent("Acknowledged"));
    expect(await screen.findByText(/Reviewed: 97/)).toBeInTheDocument();
  });

  it("keeps the change and other unsaved notes when the report can't be loaded again", async () => {
    await openPage();
    fireEvent.click(noteButton(1));
    type(noteBox(), "Not saved yet");
    answerReport = refuse;
    await choose(0, "Acknowledged");

    await waitFor(() => expect(client.getQueryState(["security-report", "report-1"])?.status).toBe("error"));
    expect(statusMenu(0)).toHaveTextContent("Acknowledged");
    expect(screen.getByText(/Reviewed: 91/)).toBeInTheDocument();
    expect(noteBox()).toHaveValue("Not saved yet");
  });

  it.each([
    ["the server refuses", refuse, "The server said no"],
    ["the connection fails", loseConnection, "Failed to fetch"],
  ])("says so and keeps the note when %s", async (_name, answer, message) => {
    const save = answerChange;
    answerChange = answer;
    await openPage();
    await choose(0, "Dismissed");
    type(noteBox(), "Our own registry");
    fireEvent.click(screen.getByRole("button", { name: "Save Note" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(noteBox()).toHaveValue("Our own registry");
    expect(statusMenu(0)).toHaveTextContent("Open");

    // Trying again does what the user asked for the first time.
    answerChange = save;
    fireEvent.click(screen.getByRole("button", { name: "Save Note" }));
    await screen.findByText("Note: Our own registry");
    expect(statusMenu(0)).toHaveTextContent("Dismissed");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("says so when a status can't be saved", async () => {
    answerChange = refuse;
    await openPage();
    await choose(0, "Acknowledged");

    expect(await screen.findByRole("alert")).toHaveTextContent("The server said no");
    expect(statusMenu(0)).toHaveTextContent("Open");
  });

  it("says whether the status menu and the note box are open", async () => {
    await openPage();
    expect(statusMenu(0)).toHaveAttribute("aria-expanded", "false");
    const menu = statusMenu(0);
    fireEvent.keyDown(menu, { key: "Enter" });
    expect(await screen.findByRole("menuitemradio", { name: "Open" })).toHaveAttribute("aria-checked", "true");
    expect(menu).toHaveAttribute("aria-expanded", "true");
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    await waitFor(() => expect(menu).toHaveAttribute("aria-expanded", "false"));

    expect(noteButton(0)).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(noteButton(0));
    expect(noteButton(0)).toHaveAttribute("aria-expanded", "true");
  });
});

it("says so when the report can't be loaded", async () => {
  answerReport = refuse;
  render(
    <QueryClientProvider client={client}>
      <ReportDetailClient reportId="report-1" />
    </QueryClientProvider>,
  );
  expect(await screen.findByText("Report not found or failed to load.")).toBeInTheDocument();
});

describe("signing off", () => {
  const notesBox = () => screen.getByRole("textbox", { name: "Sign-off notes" });

  it("shows the date and the notes", async () => {
    await openPage();
    fireEvent.click(screen.getByRole("button", { name: "Sign Off on Report" }));
    type(notesBox(), "Comfortable with this repo");
    fireEvent.click(screen.getByRole("button", { name: "Confirm Sign-Off" }));

    expect(await screen.findByText("Reviewed on Jun 1, 2026")).toBeInTheDocument();
    expect(screen.getByText(/Comfortable with this repo/)).toBeInTheDocument();
    expect(sent).toEqual([{ url: `${URL}/sign-off`, body: { notes: "Comfortable with this repo" } }]);
  });

  it.each([
    ["the server refuses", refuse, "The server said no"],
    ["the connection fails", loseConnection, "Failed to fetch"],
  ])("says so and keeps the notes when %s", async (_name, answer, message) => {
    answerChange = answer;
    await openPage();
    fireEvent.click(screen.getByRole("button", { name: "Sign Off on Report" }));
    type(notesBox(), "Comfortable with this repo");
    fireEvent.click(screen.getByRole("button", { name: "Confirm Sign-Off" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(notesBox()).toHaveValue("Comfortable with this repo");
  });
});
