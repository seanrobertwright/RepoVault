import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { closeShell, fakeApi, installBrowser, openShell } from "./open-shell";

beforeEach(() => {
  installBrowser();
  // jsdom has no layout, so it cannot scroll to an element.
  Element.prototype.scrollIntoView = () => {};
});
afterEach(closeShell);

const TIME = "2026-12-07T09:30:00.000Z";
const message = (id: string, role: string, content: string) => ({
  id,
  role,
  content,
  repoResults: null,
  createdAt: TIME,
});

/** Scout's API, with replies that arrive as the test sends them. */
function scoutApi() {
  // One for each question asked, oldest first.
  const replies: ReadableStreamDefaultController<Uint8Array>[] = [];
  let cancelled = false;
  const saved = [message("m1", "user", "Find me a parser")];
  const stream = (init?: RequestInit) => {
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => {
        replies.push(controller);
        // What the browser does with a request that is cancelled.
        init!.signal!.addEventListener("abort", () => {
          cancelled = true;
          controller.error(init!.signal!.reason);
        });
      },
    });
    return new Response(body, { headers: { "content-type": "text/event-stream" } });
  };
  const api = fakeApi({
    "/api/chat": (init) =>
      init?.method === "POST"
        ? Response.json({ id: "c1", title: "New Chat", createdAt: TIME, updatedAt: TIME })
        : Response.json([{ id: "c2", title: "Older chat", createdAt: TIME, updatedAt: TIME }]),
    "/api/chat/c1": () => Response.json({ id: "c1", messages: saved }),
    "/api/chat/c1/messages/stream": stream,
    "/api/chat/c2": () =>
      Response.json({ id: "c2", messages: [message("m9", "user", "Find me a linter")] }),
    "/api/chat/c2/messages/stream": stream,
  });
  return {
    api,
    saved,
    wasCancelled: () => cancelled,
    send: (text: string, reply = replies.length - 1) =>
      act(async () => replies[reply].enqueue(new TextEncoder().encode(text))),
    end: (reply = replies.length - 1) => act(async () => replies[reply].close()),
  };
}

/** One server-sent event, as the API writes it. */
const event = (type: string, data: object) => `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;

async function ask(question: string) {
  fireEvent.change(await screen.findByPlaceholderText(/^Describe what you want to build/), {
    target: { value: question },
  });
  fireEvent.click(screen.getByRole("button", { name: "Send message" }));
  expect(await screen.findByText(question)).toBeVisible();
}

describe("Scout", () => {
  it("shows a reply as it arrives, then the saved one", async () => {
    const scout = scoutApi();
    openShell("/scout");
    await ask("Find me a parser");
    await waitFor(() => expect(scout.api.count("POST /api/chat/c1/messages/stream")).toBe(1));
    expect(scout.api.sent("POST /api/chat/c1/messages/stream")[0].body).toEqual({
      content: "Find me a parser",
    });

    await scout.send(event("tool_call", { tool: "github_search", query: "parser" }));
    expect(await screen.findByText(/^Searching GitHub/)).toBeVisible();
    await scout.send(event("text", { content: "Try octo/" }));
    expect(await screen.findByText("Try octo/")).toBeVisible();
    await scout.send(event("text", { content: "parser" }));
    expect(await screen.findByText("Try octo/parser")).toBeVisible();

    scout.saved.push(message("m2", "assistant", "Try octo/parser, as saved"));
    await scout.send(event("done", { messageId: "m2", usage: null }));
    await scout.end();

    expect(await screen.findByText("Try octo/parser, as saved")).toBeVisible();
    expect(screen.queryByText("Try octo/parser")).toBeNull();
  });

  it("shows all of a reply that the network cuts up in the middle of an event", async () => {
    const scout = scoutApi();
    openShell("/scout");
    await ask("Find me a parser");
    const [type, data] = event("text", { content: "Try octo/parser" }).split("\n");

    await scout.send(`${type}\n`);
    await scout.send(`${data}\n\n`);

    expect(await screen.findByText("Try octo/parser")).toBeVisible();
  });

  it("stops a reply the user cancels, and lets them ask again", async () => {
    const scout = scoutApi();
    openShell("/scout");
    await ask("Find me a parser");
    await scout.send(event("text", { content: "Try octo/" }));
    expect(await screen.findByText("Try octo/")).toBeVisible();
    expect(scout.wasCancelled()).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Stop reply" }));

    await waitFor(() => expect(screen.queryByText("Try octo/")).toBeNull());
    expect(scout.wasCancelled()).toBe(true);
    expect(screen.queryByText("Dismiss")).toBeNull();

    await ask("Find me a lexer");
    await scout.send(event("text", { content: "Try octo/lexer" }));
    expect(await screen.findByText("Try octo/lexer")).toBeVisible();
  });

  it("keeps a reply in its own chat when the user opens another", async () => {
    const scout = scoutApi();
    openShell("/scout");
    await ask("Find me a parser");
    await scout.send(event("text", { content: "Try octo/" }));
    expect(await screen.findByText("Try octo/")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Older chat" }));

    expect(await screen.findByText("Find me a linter")).toBeVisible();
    expect(screen.queryByText("Try octo/")).toBeNull();
    // It isn't cancelled, so it is there when the user goes back.
    expect(scout.wasCancelled()).toBe(false);
    // The first of these buttons starts a chat. The second is the chat itself.
    fireEvent.click(screen.getAllByRole("button", { name: "New Chat" })[1]);
    expect(await screen.findByText("Try octo/")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Older chat" }));
    expect(await screen.findByText("Find me a linter")).toBeVisible();
    scout.saved.push(message("m2", "assistant", "Try octo/parser, as saved"));
    await scout.send(event("done", { messageId: "m2", usage: null }));
    await scout.end();

    expect(screen.getByText("Find me a linter")).toBeVisible();
    expect(screen.queryByText("Try octo/parser, as saved")).toBeNull();
  });

  it("shows only the new reply when the user asks in another chat", async () => {
    const scout = scoutApi();
    openShell("/scout");
    await ask("Find me a parser");
    await scout.send(event("text", { content: "Try octo/parser" }));
    fireEvent.click(screen.getByRole("button", { name: "Older chat" }));
    expect(await screen.findByText("Find me a linter")).toBeVisible();

    await ask("A fast one");
    await scout.send(event("text", { content: "Try octo/linter" }));
    expect(await screen.findByText("Try octo/linter")).toBeVisible();
    await scout.send(event("text", { content: ", or not" }), 0);
    await scout.end(0);

    expect(screen.getByText("Try octo/linter")).toBeVisible();
    expect(screen.getByRole("button", { name: "Stop reply" })).toBeVisible();
  });

  it("shows the chat opened last, even if an earlier one loads after it", async () => {
    const scout = scoutApi();
    const olderChat = scout.api.answers["/api/chat/c2"];
    let finishLoading!: () => void;
    scout.api.answers["/api/chat/c2"] = async (init, query) => {
      await new Promise<void>((resolve) => (finishLoading = resolve));
      return olderChat(init, query);
    };
    scout.api.answers["/api/chat"] = () =>
      Response.json([
        { id: "c1", title: "Parser chat", createdAt: TIME, updatedAt: TIME },
        { id: "c2", title: "Older chat", createdAt: TIME, updatedAt: TIME },
      ]);
    openShell("/scout");

    fireEvent.click(await screen.findByRole("button", { name: "Older chat" }));
    fireEvent.click(screen.getByRole("button", { name: "Parser chat" }));
    expect(await screen.findByText("Find me a parser")).toBeVisible();
    await act(async () => finishLoading());

    expect(screen.getByText("Find me a parser")).toBeVisible();
    expect(screen.queryByText("Find me a linter")).toBeNull();
  });

  it("keeps what had arrived when a reply stops with an error", async () => {
    const scout = scoutApi();
    openShell("/scout");
    await ask("Find me a parser");
    await scout.send(event("text", { content: "Try octo/" }));
    expect(await screen.findByText("Try octo/")).toBeVisible();

    await scout.send(event("error", { message: "The AI provider stopped: Overloaded" }));
    await scout.end();

    expect(await screen.findByText("The AI provider stopped: Overloaded")).toBeVisible();
    expect(screen.getByText("Try octo/")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Stop reply" })).toBeNull();
  });

  it("asks the user before Scout changes their data, until the reply ends", async () => {
    const scout = scoutApi();
    openShell("/scout");
    await ask("Save octo/parser");

    await scout.send(event("approval", { id: "a1", tool: "save_repo", action: "Save octo/parser to your vault" }));

    const prompt = await screen.findByRole("group", { name: "Scout asks to change your data" });
    expect(prompt).toHaveTextContent("Save octo/parser to your vault");
    expect(prompt).toHaveFocus();
    expect(screen.getByRole("button", { name: "Allow" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Deny" })).toBeVisible();

    // Closing the reply denies it in the app, and the prompt goes with it.
    fireEvent.click(screen.getByRole("button", { name: "Stop reply" }));
    await waitFor(() => expect(screen.queryByRole("group", { name: "Scout asks to change your data" })).toBeNull());
    expect(scout.wasCancelled()).toBe(true);
  });

  it("keeps a notice about the chat after the reply", async () => {
    const scout = scoutApi();
    openShell("/scout");
    await ask("Find me a parser");

    await scout.send(event("notice", { message: "Antigravity has forgotten the earlier messages." }));
    scout.saved.push(message("m2", "assistant", "Try octo/parser"));
    await scout.send(event("done", { messageId: "m2", usage: null }));
    await scout.end();

    expect(await screen.findByText("Try octo/parser")).toBeVisible();
    const notice = screen.getByText("Antigravity has forgotten the earlier messages.");
    expect(notice).toBeVisible();
    expect(notice).toHaveAttribute("role", "status");
  });

  it("says how to turn web search on when it is off", async () => {
    const scout = scoutApi();
    scout.api.answers["/api/pages/scout"] = () => Response.json({ webSearch: false });
    openShell("/scout");

    expect(await screen.findByText(/Web search is off, so Scout searches GitHub only/)).toBeVisible();
    expect(screen.getByRole("link", { name: "Instance settings" })).toHaveAttribute("href", "/settings/instance");
  });

  it("says nothing about web search when it is on", async () => {
    const scout = scoutApi();
    scout.api.answers["/api/pages/scout"] = () => Response.json({ webSearch: true });
    openShell("/scout");
    await ask("Find me a parser");

    await waitFor(() => expect(scout.api.count("GET /api/pages/scout")).toBe(1));
    expect(screen.queryByText(/Web search is off/)).toBeNull();
  });
});
