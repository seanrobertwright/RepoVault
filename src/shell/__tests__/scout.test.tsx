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

/** Scout's API, with a reply that arrives as the test sends it. */
function scoutApi() {
  let reply!: ReadableStreamDefaultController<Uint8Array>;
  let cancelled = false;
  const saved = [message("m1", "user", "Find me a parser")];
  const api = fakeApi({
    "/api/chat": (init) =>
      init?.method === "POST"
        ? Response.json({ id: "c1", title: "New Chat", createdAt: TIME, updatedAt: TIME })
        : Response.json([]),
    "/api/chat/c1": () => Response.json({ id: "c1", messages: saved }),
    "/api/chat/c1/messages/stream": (init) => {
      const body = new ReadableStream<Uint8Array>({
        start: (controller) => {
          reply = controller;
        },
      });
      // What the browser does with a request that is cancelled.
      init!.signal!.addEventListener("abort", () => {
        cancelled = true;
        reply.error(init!.signal!.reason);
      });
      return new Response(body, { headers: { "content-type": "text/event-stream" } });
    },
  });
  return {
    api,
    saved,
    wasCancelled: () => cancelled,
    send: (text: string) => act(async () => reply.enqueue(new TextEncoder().encode(text))),
    end: () => act(async () => reply.close()),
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
});
