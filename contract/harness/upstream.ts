import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { isDeepStrictEqual } from "node:util";
import type { Json } from "./mask";

/** A request the fake upstream server expects, and its answer. */
export interface Stub {
  method: string;
  /**
   * The real URL, for example https://api.github.com/user. Query parameters can be in any
   * order. A parameter whose value is `<any>` matches any value, such as a time the
   * backend works out from the clock.
   */
  url: string;
  /** Text the request body must contain, for example the name of a GraphQL query. */
  bodyIncludes?: string;
  /** Headers the request must have, with these exact values, such as the key of an AI API. */
  headers?: Record<string, string>;
  /**
   * The JSON the request body must be, exactly, in any key order. Cases of a handler
   * that changes something at GitHub name it, so that they check what is sent.
   */
  body?: Json;
  /**
   * How many requests it answers. After them it is used up, and the next stub for the
   * same request answers, as GitHub answers a request again once a rate limit ends.
   * Defaults to every request.
   */
  times?: number;
  reply: {
    /** Defaults to 200. */
    status?: number;
    headers?: Record<string, string>;
    /** How long to wait before answering, to keep work that waits for it going. */
    delayMs?: number;
    /**
     * Sends the answer and then keeps it open, as a provider does while it writes a long
     * answer, until the backend closes the request. `openAnswers` counts these.
     */
    stall?: boolean;
  } & (
    | { json?: Json; text?: never; base64?: never }
    | { text: string; json?: never; base64?: never }
    | { base64: string; json?: never; text?: never }
  );
}

export interface UpstreamRequest {
  method: string;
  url: string;
  /** Whether a stub matched it. */
  expected: boolean;
  /** What the request sent, as text. */
  body: string;
}

/** The suite's own endpoints. No upstream host can have this name. */
const CONTROL = "/__contract";

/** `/api.github.com/user` stands for `https://api.github.com/user`. Local servers use http. */
function realUrl(path: string): string {
  const [, host, rest] = /^\/([^/?]+)(.*)$/.exec(path) ?? [];
  if (!host) return path;
  const scheme = /^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "http" : "https";
  return normalise(`${scheme}://${host}${rest}`);
}

function normalise(url: string): string {
  const parsed = new URL(url);
  parsed.searchParams.sort();
  return parsed.href;
}

const ANY = "<any>";

/** Whether `url`, already normalised, is the stub's URL. */
function matches(stubUrl: string, url: string): boolean {
  const wanted = new URL(stubUrl);
  const got = new URL(url);
  for (const [name, value] of wanted.searchParams) {
    if (value === ANY && got.searchParams.has(name)) got.searchParams.set(name, ANY);
  }
  return normalise(wanted.href) === normalise(got.href);
}

async function readBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

/** Whether `text` is JSON equal to `expected`, whatever the order of its keys. */
function sameJson(text: string, expected: Json): boolean {
  try {
    return isDeepStrictEqual(JSON.parse(text), expected);
  } catch {
    return false;
  }
}

function content(reply: Stub["reply"]): { type: string; body: string | Buffer } {
  if (reply.text !== undefined) return { type: "text/plain; charset=utf-8", body: reply.text };
  if (reply.base64 !== undefined) return { type: "application/octet-stream", body: Buffer.from(reply.base64, "base64") };
  if (reply.json !== undefined) return { type: "application/json; charset=utf-8", body: JSON.stringify(reply.json) };
  return { type: "text/plain", body: "" };
}

/**
 * Starts the one server that stands in for every service the backend calls.
 * A backend reaches `https://<host>/<path>` at `<url>/<host>/<path>`.
 */
export async function startUpstream(port = 0): Promise<{ url: string; close: () => Promise<void> }> {
  let stubs: Stub[] = [];
  /** How many requests each stub has answered, by its place in `stubs`. */
  let answered: number[] = [];
  let requests: UpstreamRequest[] = [];
  /** Stalled answers that the backend hasn't closed yet. */
  let open = 0;

  const server = createServer(async (request, response) => {
    const method = request.method ?? "";
    const path = request.url ?? "";
    const body = await readBody(request);

    if (path === `${CONTROL}/stubs`) {
      stubs = JSON.parse(body);
      answered = stubs.map(() => 0);
      response.end();
      return;
    }
    if (path === `${CONTROL}/open`) {
      response.end(JSON.stringify(open));
      return;
    }
    if (path === `${CONTROL}/requests`) {
      response.end(JSON.stringify(requests));
      requests = [];
      return;
    }

    const url = realUrl(path);
    const index = stubs.findIndex(
      (candidate, at) =>
        candidate.method === method &&
        matches(candidate.url, url) &&
        body.includes(candidate.bodyIncludes ?? "") &&
        Object.entries(candidate.headers ?? {}).every(
          ([name, value]) => request.headers[name.toLowerCase()] === value,
        ) &&
        (candidate.body === undefined || sameJson(body, candidate.body)) &&
        answered[at] < (candidate.times ?? Infinity),
    );
    const stub = index === -1 ? undefined : stubs[index];
    if (stub) answered[index] += 1;
    requests.push({ method, url, expected: stub !== undefined, body });
    if (!stub) {
      // Client libraries retry a 5xx, which would only make the case slow to fail.
      response.writeHead(422, { "content-type": "application/json" });
      response.end(JSON.stringify({ message: `The contract case doesn't expect ${method} ${url}` }));
      return;
    }

    if (stub.reply.delayMs) await new Promise((resolve) => setTimeout(resolve, stub.reply.delayMs));
    const { type, body: answer } = content(stub.reply);
    const headers: Record<string, string> = { "content-type": type, ...stub.reply.headers };
    // The client follows a redirect to the address it is given, so send it here too.
    if (headers.location) headers.location = headers.location.replace(/^https?:\/\//, `${origin}/`);
    response.writeHead(stub.reply.status ?? 200, headers);
    if (stub.reply.stall) {
      open += 1;
      response.once("close", () => (open -= 1));
      response.write(answer);
      return;
    }
    response.end(answer);
  });

  // Node closes a connection after 5 s idle by default. The Rust server's HTTP client keeps
  // idle connections for longer and can send a request on one that Node has just closed,
  // which fails the case with "error sending request". The suite closes the server itself.
  server.keepAliveTimeout = 0;

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  return {
    url: origin,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

/** Controls a running fake from another process. */
export function upstreamClient(url: string) {
  return {
    /** Replaces the expected requests. */
    async stub(stubs: Stub[]): Promise<void> {
      await fetch(`${url}${CONTROL}/stubs`, { method: "PUT", body: JSON.stringify(stubs) });
    },
    /** How many stalled answers the backend still has open. */
    async openAnswers(): Promise<number> {
      return (await fetch(`${url}${CONTROL}/open`)).json();
    },
    /** The requests received since the last call. */
    async takeRequests(): Promise<UpstreamRequest[]> {
      return (await fetch(`${url}${CONTROL}/requests`)).json();
    },
  };
}
