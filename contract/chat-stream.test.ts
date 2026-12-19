import { createClient } from "@libsql/client";
import { afterAll, expect, inject, it } from "vitest";
import { adaChooses } from "./cases/chat";
import { urlFor } from "./harness/backends";
import { connect } from "./harness/database";
import { SEED } from "./harness/seed";
import { signIn } from "./harness/sign-in";
import { upstreamClient } from "./harness/upstream";

// A reader who goes away while Scout answers. What arrived by then depends on timing, so
// it has no golden file. Next.js saved what had arrived as the answer, and Rust saves no
// answer (see "A reader who goes away leaves no answer" in intended-differences.json), so
// this checks only what both do.

const { servers, databaseUrl, upstreamUrl } = inject("contract");
const client = createClient({ url: databaseUrl });
const database = connect(client);
const upstream = upstreamClient(upstreamUrl);

afterAll(() => client.close());

/** Waits until `done` says so, for at most five seconds. */
async function until(done: () => Promise<boolean>) {
  const end = Date.now() + 5_000;
  while (!(await done())) {
    if (Date.now() > end) throw new Error("It didn't happen within five seconds.");
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

it("stops the request to the provider when the reader goes away, and keeps the question", async () => {
  await database.reset(SEED);
  for (const sql of adaChooses("openai-compat", "ada-openai-key", "https://llm.example.com/v1")) {
    await client.execute(sql);
  }
  const session = await signIn(client, "user-ada");
  // The provider sends the start of an answer, then keeps writing it.
  const start = { choices: [{ index: 0, delta: { role: "assistant", content: "Thinking" }, finish_reason: null }] };
  await upstream.stub([
    {
      method: "POST",
      url: "https://llm.example.com/v1/chat/completions",
      headers: { authorization: "Bearer ada-openai-key" },
      reply: {
        text: `data: ${JSON.stringify(start)}\n\n`,
        headers: { "content-type": "text/event-stream; charset=utf-8" },
        stall: true,
      },
    },
  ]);

  const url = urlFor(servers, "/api/chat/chat-ada-empty/messages/stream");
  const reading = new AbortController();
  const response = await fetch(url, {
    method: "POST",
    headers: { ...session, origin: new URL(url).origin, "content-type": "application/json" },
    body: JSON.stringify({ content: "Is there a Rust parser?" }),
    signal: reading.signal,
  });
  expect(response.status).toBe(200);
  const reader = (response.body as ReadableStream<Uint8Array>).getReader();
  const decoder = new TextDecoder();
  let received = "";
  while (!received.includes("\n\n")) {
    const { value, done } = await reader.read();
    if (done) break;
    received += decoder.decode(value, { stream: true });
  }
  expect(received).toBe(`event: text\ndata: {"content":"Thinking"}\n\n`);
  expect(await upstream.openAnswers()).toBe(1);

  reading.abort();
  await until(async () => (await upstream.openAnswers()) === 0);

  const { rows } = await client.execute(
    "SELECT role, content FROM ChatMessage WHERE sessionId = 'chat-ada-empty' ORDER BY createdAt",
  );
  const [question, ...answer] = rows.map(({ role, content }) => [role, content]);
  expect(question).toEqual(["user", "Is there a Rust parser?"]);
  expect([[], [["assistant", "Thinking"]]]).toContainEqual(answer);
  expect((await upstream.takeRequests()).filter(({ expected }) => !expected)).toEqual([]);
});
