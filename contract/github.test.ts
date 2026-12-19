import { createClient } from "@libsql/client";
import { afterAll, beforeEach, describe, expect, inject, it } from "vitest";
import { urlFor } from "./harness/backends";
import { connect } from "./harness/database";
import { SEED } from "./harness/seed";
import { signIn } from "./harness/sign-in";
import { type Stub, upstreamClient } from "./harness/upstream";

// What the handlers that ask GitHub do across requests: answers are cached for five
// minutes for the user who asked, and a token that GitHub refuses with a 401 is forgotten.
// These steps depend on what the server holds, or change Account in a GET, so they have
// no golden files.

const { servers, databaseUrl, upstreamUrl } = inject("contract");
const client = createClient({ url: databaseUrl });
const database = connect(client);
const upstream = upstreamClient(upstreamUrl);

afterAll(() => client.close());

beforeEach(() => database.reset(SEED));

async function get(path: string, cookie: string) {
  const response = await fetch(urlFor(servers, path), { headers: { cookie } });
  return { status: response.status, body: await response.json() };
}

/** GitHub's answer to every request for the private repo's branches, whoever asks. */
const branchesAnswer = (reply: Stub["reply"]): Stub[] => [
  { method: "GET", url: "https://api.github.com/repos/acme/private-cache/branches?per_page=100", reply },
];

describe("a GitHub answer cached for one user", () => {
  const path = "/api/github/branches?owner=acme&repo=private-cache";

  it("is never shown to another user, who gets GitHub's own refusal", async () => {
    const ada = (await signIn(client, "user-ada")).cookie;
    const bob = (await signIn(client, "user-bob")).cookie;

    await upstream.stub(branchesAnswer({ json: [{ name: "secret-plans", protected: false }] }));
    const first = await get(path, ada);
    expect(first.status).toBe(200);
    expect(first.body.items).toEqual([{ name: "secret-plans", protected: false }]);

    // Bob may not see the repo.
    await upstream.stub(branchesAnswer({ status: 404, json: { message: "Not Found" } }));
    expect(await get(path, bob)).toEqual({ status: 404, body: { error: "Repository not found", items: [] } });
    expect((await upstream.takeRequests()).map(({ url }) => url)).toEqual([
      "https://api.github.com/repos/acme/private-cache/branches?per_page=100",
      "https://api.github.com/repos/acme/private-cache/branches?per_page=100",
    ]);

    // Ada's answer is still cached for her, so GitHub isn't asked again.
    const again = await get(path, ada);
    expect(again.body.items).toEqual([{ name: "secret-plans", protected: false }]);
    expect(await upstream.takeRequests()).toEqual([]);
  });
});

const tokenOf = async (userId: string) =>
  (await client.execute({ sql: "SELECT access_token FROM Account WHERE userId = ?", args: [userId] })).rows[0]
    ?.access_token ?? null;

/** Each GET route that asks GitHub, and the GitHub addresses it asks first. */
const ROUTES: Array<[string, string[]]> = [
  ["/api/github/repo?fullName=acme%2Frefused", ["/repos/acme/refused"]],
  ["/api/github/tree?owner=acme&repo=refused", ["/repos/acme/refused/git/trees/HEAD?recursive=1"]],
  ["/api/github/blob?owner=acme&repo=refused&path=README.md", ["/repos/acme/refused/contents/README.md"]],
  ["/api/github/content?owner=acme&repo=refused&path=README.md", ["/repos/acme/refused/contents/README.md"]],
  ["/api/github/branches?owner=acme&repo=refused", ["/repos/acme/refused/branches?per_page=100"]],
  ["/api/github/commits?owner=acme&repo=refused", ["/repos/acme/refused/commits?per_page=25&page=1"]],
  ["/api/github/commits/c0ffee?owner=acme&repo=refused", ["/repos/acme/refused/commits/c0ffee"]],
  [
    "/api/github/checks?owner=acme&repo=refused&ref=c0ffee",
    ["/repos/acme/refused/commits/c0ffee/check-runs", "/repos/acme/refused/commits/c0ffee/status"],
  ],
  [
    "/api/github/stats?owner=acme&repo=refused",
    [
      "/repos/acme/refused/stats/contributors",
      "/repos/acme/refused/stats/commit_activity",
      "/repos/acme/refused/stats/code_frequency",
      "/repos/acme/refused/languages",
    ],
  ],
  [
    "/api/github/wiki?owner=acme&repo=refused",
    ["/repos/acme/refused.wiki/git/trees/master?recursive=true", "/repos/acme/refused.wiki/git/trees/main?recursive=true"],
  ],
  ["/api/github/status?repos=acme%2Frefused", ["/user/starred/acme/refused", "/user/repos?type=forks&per_page=100&sort=updated"]],
  ["/api/search?endpoint=code&q=refused", ["/search/code?q=refused&page=1&per_page=20"]],
  ["/api/pages/viewer/overview?owner=acme&repo=refused", ["/repos/acme/refused", "/repos/acme/refused/readme"]],
  ["/api/pages/viewer/file?owner=acme&repo=refused&branch=main&path=a.md", ["/repos/acme/refused/contents/a.md?ref=main"]],
  ["/api/pages/viewer/branches?owner=acme&repo=refused", ["/repos/acme/refused", "/repos/acme/refused/branches?per_page=100"]],
  ["/api/pages/viewer/commits?owner=acme&repo=refused", ["/repos/acme/refused/commits?per_page=30"]],
  [
    "/api/github/issues?owner=acme&repo=refused",
    ["/repos/acme/refused/issues?state=open&page=1&per_page=25&sort=updated&direction=desc"],
  ],
  ["/api/github/issues/12?owner=acme&repo=refused", ["/repos/acme/refused/issues/12"]],
  ["/api/github/issues/12/comments?owner=acme&repo=refused", ["/repos/acme/refused/issues/12/comments?per_page=50"]],
  ["/api/github/labels?owner=acme&repo=refused", ["/repos/acme/refused/labels?per_page=100"]],
  ["/api/github/milestones?owner=acme&repo=refused", ["/repos/acme/refused/milestones?state=open&per_page=100"]],
  ["/api/github/notifications", ["/notifications?all=false&participating=false&page=1&per_page=30"]],
  ["/api/github/notifications/unread-count", ["/notifications?all=false&per_page=100"]],
  ["/api/github/users?search=refused", ["/search/users?q=refused&per_page=10"]],
  ["/api/github/users?login=refused", ["/users/refused"]],
  ["/api/github/users/followers", ["/user/followers?per_page=100", "/user/following?per_page=100"]],
  ["/api/github/users/grace/contributions", ["POST /graphql"]],
  [
    "/api/github/analytics?owner=acme&repo=refused",
    [
      "/repos/acme/refused/deployments?per_page=100",
      "/repos/acme/refused/commits?since=<any>&per_page=100",
      "/repos/acme/refused/pulls?state=closed&sort=updated&direction=desc&per_page=100",
    ],
  ],
  [
    "/api/github/security?owner=acme&repo=refused",
    [
      "/repos/acme/refused/dependabot/alerts?state=open&per_page=100",
      "/repos/acme/refused/code-scanning/alerts?state=open&per_page=100",
      "/repos/acme/refused/dependency-graph/sbom",
    ],
  ],
  ["/api/github/projects?owner=acme&repo=refused", ["POST /graphql"]],
  ["/api/github/actions/workflows?owner=acme&repo=refused", ["/repos/acme/refused/actions/workflows"]],
  ["/api/github/actions/runs?owner=acme&repo=refused", ["/repos/acme/refused/actions/runs?page=1&per_page=20"]],
  ["/api/github/actions/runs/5?owner=acme&repo=refused", ["/repos/acme/refused/actions/runs/5"]],
  ["/api/github/actions/runs/5/jobs?owner=acme&repo=refused", ["/repos/acme/refused/actions/runs/5/jobs?per_page=100"]],
  ["/api/github/actions/runs/5/artifacts?owner=acme&repo=refused", ["/repos/acme/refused/actions/runs/5/artifacts"]],
  ["/api/github/actions/jobs/7/logs?owner=acme&repo=refused", ["/repos/acme/refused/actions/jobs/7/logs"]],
  ["/api/github/actions/artifacts/9?owner=acme&repo=refused", ["/repos/acme/refused/actions/artifacts/9/zip"]],
  ["/api/github/actions/environments?owner=acme&repo=refused", ["/repos/acme/refused/environments"]],
  ["/api/github/actions/runners?owner=acme&repo=refused", ["/repos/acme/refused/actions/runners"]],
  ["/api/github/actions/secrets?owner=acme&repo=refused", ["/repos/acme/refused/actions/secrets"]],
  ["/api/github/actions/variables?owner=acme&repo=refused", ["/repos/acme/refused/actions/variables"]],
  ["/api/github/repos/settings?owner=acme&repo=refused", ["/repos/acme/refused"]],
  ["/api/github/repos/collaborators?owner=acme&repo=refused", ["/repos/acme/refused/collaborators?per_page=100"]],
  [
    "/api/github/repos/branch-protection?owner=acme&repo=refused&branch=main",
    ["/repos/acme/refused/branches/main/protection"],
  ],
  ["/api/repos/github%3Aacme%2Frefused/readme", ["/repos/acme/refused/readme"]],
  ["/api/repos/github%3Aacme%2Frefused/contents", ["/repos/acme/refused/contents/"]],
  ["/api/repos/github%3Aacme%2Frefused/github-info", ["/repos/acme/refused"]],
  ["/api/repos/repo-alpha/thumbnail", ["/repos/acme/alpha/readme"]],
  ["/api/github/star?fullName=acme%2Frefused", ["/user/starred/acme/refused"]],
  [
    "/api/github/pulls?owner=acme&repo=refused&state=open",
    ["/repos/acme/refused/pulls?state=open&per_page=25&page=1&sort=updated&direction=desc"],
  ],
  ["/api/github/pulls/12?owner=acme&repo=refused", ["/repos/acme/refused/pulls/12"]],
  ["/api/github/pulls/12/files?owner=acme&repo=refused", ["/repos/acme/refused/pulls/12/files?per_page=100"]],
  ["/api/github/pulls/12/comments?owner=acme&repo=refused", ["/repos/acme/refused/pulls/12/comments?per_page=100"]],
  ["/api/github/pulls/12/reviews?owner=acme&repo=refused", ["/repos/acme/refused/pulls/12/reviews"]],
  ["/api/pages/viewer/new-pull-request?owner=acme&repo=refused", ["/repos/acme/refused"]],
  ["/api/trending?refresh=true", ["/search/repositories?q=<any>&sort=stars&order=desc&per_page=50"]],
];

/** GitHub's answer to each path, a GET unless it starts with another method, as in "POST /graphql". */
const githubAnswers = (paths: string[], status: number) =>
  upstream.stub(
    paths.map((path) => {
      const [, method = "GET", address] = /^(?:([A-Z]+) )?(.*)$/.exec(path) ?? [];
      return {
        method,
        url: `https://api.github.com${address}`,
        reply: { status, json: { message: status === 401 ? "Bad credentials" : "Refused" } },
      };
    }),
  );

describe.each(ROUTES)("%s, when GitHub refuses the token", (path, githubPaths) => {
  it("forgets the token after a 401 and asks the user to sign in with GitHub again", async () => {
    const { cookie } = await signIn(client, "user-ada");
    await githubAnswers(githubPaths, 401);

    expect(await get(path, cookie)).toEqual({ status: 401, body: { error: "github_reauth_required" } });
    expect(await tokenOf("user-ada")).toBeNull();
    await upstream.takeRequests();
  });

  it("keeps the token after a 403", async () => {
    const { cookie } = await signIn(client, "user-ada");
    await githubAnswers(githubPaths, 403);

    await get(path, cookie);
    expect(await tokenOf("user-ada")).toBe("token-ada");
    await upstream.takeRequests();
  });
});
