// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createMask, scrub } from "../mask";

const STARTED = Date.parse("2026-06-01T12:00:00.000Z");
const mask = () => createMask({ seededIds: new Set(["tag-rust"]), startedAt: STARTED, finishedAt: STARTED + 50 });

describe("mask", () => {
  it("names seeded IDs and numbers new ones by first appearance, across the response and the database", () => {
    const m = mask();
    expect(m({ id: "cm1", tagId: "tag-rust", repoId: "cm2", user_id: "cm3" }, "response")).toEqual({
      id: "<id:new-1>",
      tagId: "<id:tag-rust>",
      repoId: "<id:new-2>",
      user_id: "<id:new-3>",
    });
    expect(m([{ id: "cm2" }], "database")).toEqual([{ id: "<id:new-2>" }]);
  });

  it("keeps the name of an AI provider visible, because it is the same on every run", () => {
    expect(mask()([{ id: "anthropic" }, { id: "openai-compat" }, { id: "cm1" }], "response")).toEqual([
      { id: "anthropic" },
      { id: "openai-compat" },
      { id: "<id:new-1>" },
    ]);
  });

  it("tells a timestamp from this case apart from an older one", () => {
    expect(
      mask()({ createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-06-01T12:00:00.020Z" }, "response"),
    ).toEqual({ createdAt: "<time:earlier>", updatedAt: "<time:now>" });
  });

  it("counts a time a backend wrote a moment after the response as this case's, because clocks differ", () => {
    expect(
      mask()({ updatedAt: "2026-06-01T12:00:00.300Z", expires: "2026-06-01T12:00:01.100Z" }, "response"),
    ).toEqual({ updatedAt: "<time:now>", expires: "<time:later>" });
  });

  it("counts a time from a server's clock that runs a little ahead of the suite's as this case", () => {
    expect(mask()({ updatedAt: "2026-06-01T12:00:00.080Z" }, "response")).toEqual({ updatedAt: "<time:now>" });
    expect(mask()({ updatedAt: "2026-06-01T12:00:02.000Z" }, "response")).toEqual({ updatedAt: "<time:later>" });
  });

  it("counts a time just before the request as earlier, such as the session the suite made for it", () => {
    expect(mask()({ lastSeenAt: "2026-06-01T11:59:59.990Z" }, "response")).toEqual({ lastSeenAt: "<time:earlier>" });
  });

  it("leaves a timestamp in the wrong format visible, so that the case fails", () => {
    const stored = "2026-01-01T00:00:00.000+00:00";
    expect(mask()({ createdAt: stored }, "response")).toEqual({ createdAt: stored });
    expect(mask()({ createdAt: stored }, "database")).toEqual({ createdAt: "<time:earlier>" });
  });

  it("names the form of a timestamp that SQLite's defaults write, so that a port writing another form fails", () => {
    expect(mask()({ firstSeenAt: "2026-01-01 00:00:00", seenAt: "2026-06-01 12:00:00" }, "database")).toEqual({
      firstSeenAt: "<sqlite-time:earlier>",
      seenAt: "<sqlite-time:now>",
    });
    expect(mask()({ firstSeenAt: "2026-06-01 12:00:00" }, "response")).toEqual({ firstSeenAt: "2026-06-01 12:00:00" });
  });

  it("masks IDs and timestamps inside a column that holds JSON, and keeps the column as text", () => {
    const findings = JSON.stringify([{ testId: "secrets", reviewedAt: "2026-06-01T12:00:00.020Z", tagId: "tag-rust" }]);
    expect(mask()({ findings }, "database")).toEqual({
      findings: '[{"testId":"secrets","reviewedAt":"<time:now>","tagId":"<id:tag-rust>"}]',
    });
  });

  it("keeps the name of a security check, which is not the ID of a row", () => {
    expect(mask()({ testId: "secrets" }, "response")).toEqual({ testId: "secrets" });
  });

  it("keeps the ID of a repo's content for AI search, such as a file path or an issue number", () => {
    const result = { contentId: "README.md", content_id: "12" };
    expect(mask()(result, "response")).toEqual(result);
  });

  it("keeps an ID that names a repo on GitHub, which is the same on every run", () => {
    expect(mask()({ viewerId: "github:bobs/gamma" }, "response")).toEqual({ viewerId: "github:bobs/gamma" });
  });

  it("keeps everything else, including numeric IDs and nulls", () => {
    const body = { githubId: 1001, name: "tag", description: null, ok: true };
    expect(mask()(body, "response")).toEqual(body);
  });
});

describe("scrub", () => {
  it.each([
    ["a GitHub token", `gh${"o_"}${"a1B2".repeat(9)}`],
    ["a fine-grained GitHub token", `github${"_pat_"}${"a1B2".repeat(9)}`],
    ["an Anthropic key", `sk${"-ant-"}api03-${"a1B2".repeat(9)}`],
    ["an OpenAI key", `sk${"-"}${"a1B2".repeat(9)}`],
    ["a bearer header", `Bearer ${"a1B2".repeat(9)}`],
  ])("removes %s inside other text", (_name, secret) => {
    expect(scrub({ text: `before ${secret} after` })).toEqual({ text: "before <token> after" });
  });

  it("removes fields that hold secrets, whatever their value looks like", () => {
    expect(
      scrub({
        access_token: "opaque",
        sessionToken: "opaque",
        token_hash: "ab12",
        apiKey: "",
        api_key: "iv:tag:value",
        refresh_token: null,
      }),
    ).toEqual({
      access_token: "<token>",
      sessionToken: "<token>",
      token_hash: "<token>",
      apiKey: "",
      api_key: "<token>",
      refresh_token: null,
    });
  });

  it("hides the random values of a sign-in in the address it sends the browser to", () => {
    const github = "https://github.com/login/oauth/authorize?client_id=c&state=Xy-1&code_challenge=Ab_2&code_challenge_method=S256";
    expect(scrub({ location: github, text: github })).toEqual({
      location:
        "https://github.com/login/oauth/authorize?client_id=c&state=<random>&code_challenge=<random>&code_challenge_method=S256",
      text: github,
    });
  });

  it("removes the values of cookies, but keeps their names and attributes", () => {
    const session = "authjs.session-token=0b9c2f6e; Path=/; Expires=Wed, 09 Jun 2027 10:18:14 GMT; HttpOnly";
    expect(scrub({ "set-cookie": `${session}, __Secure-state=a=b, old=; Max-Age=0` })).toEqual({
      "set-cookie":
        "authjs.session-token=<token>; Path=/; Expires=Wed, 09 Jun 2027 10:18:14 GMT; HttpOnly, " +
        "__Secure-state=<token>, old=; Max-Age=0",
    });
    expect(scrub({ "Set-Cookie": "theme=dark" })).toEqual({ "Set-Cookie": "theme=<token>" });
  });

  it("removes email addresses other than the reserved example ones", () => {
    expect(scrub(["Jo <jo.b+x@mail.test.org>", "ada@example.com"])).toEqual(["Jo <<email>>", "ada@example.com"]);
  });

  it("keeps only that a stack trace was sent, because its text names the server's folders", () => {
    expect(scrub({ stack: "Error: boom\n    at /home/someone/app/route.js:1:1", error: "boom" })).toEqual({
      stack: "<stack trace>",
      error: "boom",
    });
  });
});
