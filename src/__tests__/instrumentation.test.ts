// @vitest-environment node
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { startActiveObservation } from "@langfuse/tracing";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { register } from "../../instrumentation";

/** Stands in for Langfuse, and for the address traces go to when none is set. */
let langfuse: Server;
const requests: string[] = [];

beforeAll(async () => {
  langfuse = createServer((request, response) => {
    requests.push(`${request.method} ${request.url}`);
    request.resume();
    response.end("{}");
  });
  await new Promise<void>((resolve) => langfuse.listen(0, "127.0.0.1", resolve));
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  vi.stubEnv("LANGFUSE_BASE_URL", `http://127.0.0.1:${(langfuse.address() as AddressInfo).port}`);
  // Send each trace at once instead of collecting them.
  vi.stubEnv("LANGFUSE_FLUSH_AT", "1");
});

afterAll(() => {
  vi.unstubAllEnvs();
  langfuse.close();
});

const trace = () =>
  startActiveObservation("ai-chat", async (span) => {
    span.update({ input: "private code" });
  });

// One test, because tracing can only be started once per process.
it("sends AI requests to Langfuse only when both of its keys and its address are set", async () => {
  const address = `http://127.0.0.1:${(langfuse.address() as AddressInfo).port}`;
  for (const [publicKey, secretKey] of [[undefined, undefined], ["", ""], ["pk-test", ""], ["", "sk-test"]]) {
    vi.stubEnv("LANGFUSE_PUBLIC_KEY", publicKey);
    vi.stubEnv("LANGFUSE_SECRET_KEY", secretKey);
    await register();
    await trace();
  }
  // Both keys but no address. Started then, tracing would send to Langfuse's cloud, and
  // couldn't be started again for the address below.
  vi.stubEnv("LANGFUSE_PUBLIC_KEY", "pk-test");
  vi.stubEnv("LANGFUSE_SECRET_KEY", "sk-test");
  vi.stubEnv("LANGFUSE_BASE_URL", "");
  await register();
  await trace();
  await new Promise((resolve) => setTimeout(resolve, 500));
  expect(requests).toEqual([]);

  vi.stubEnv("LANGFUSE_BASE_URL", address);
  await register();
  await trace();
  await vi.waitFor(() => expect(requests).toContain("POST /api/public/otel/v1/traces"), 5_000);
  // The 500 ms pause and the 5 s wait above need more than vitest's 5 s default.
}, 20_000);
