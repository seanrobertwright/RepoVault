import type { ContractCase } from "../harness/case";
import type { Json } from "../harness/mask";
import { answer, github, graphql, hidden, refused } from "./github-stubs";

// A repo's insights: delivery analytics, GitHub's security alerts and GitHub's projects.
// They pass on what GitHub answers with the user's token, so "another user" is a user
// whom GitHub doesn't let see the repo.

const DAY = 86_400_000;
/** A time `days` before the cases are loaded. Analytics count what happened since a day the clock decides. */
const daysAgo = (days: number) => new Date(Date.now() - days * DAY).toISOString();

const REPO = "/repos/acme/gadget";
const DEPLOYMENTS = `${REPO}/deployments?per_page=100`;
const COMMITS = `${REPO}/commits?since=<any>&per_page=100`;
const PULLS = `${REPO}/pulls?state=closed&sort=updated&direction=desc&per_page=100`;
const statuses = (id: number) => `${REPO}/deployments/${id}/statuses?per_page=1`;

const deployment = (id: number, createdAt: string): Json => ({ id, environment: "production", created_at: createdAt });

const pull = (number: number, createdAt: string, mergedAt: string | null): Json => ({
  number,
  state: "closed",
  created_at: createdAt,
  merged_at: mergedAt,
});

const commit = (sha: string, login: string | null, name: string | null): Json => ({
  sha,
  author: login === null ? null : { login },
  commit: name === null ? {} : { author: { name } },
});

/** Two deployments in the last 30 days, of which one failed, and an older one. */
const ANALYTICS = [
  github(DEPLOYMENTS, [deployment(11, daysAgo(2)), deployment(12, daysAgo(5)), deployment(13, daysAgo(100))]),
  github(statuses(11), [{ state: "success" }]),
  github(statuses(12), [{ state: "failure" }]),
  github(COMMITS, [
    commit("a1", "ada", "Ada"),
    commit("a2", "ada", "Ada"),
    commit("g1", "grace", "Grace"),
    commit("a3", "ada", "Ada"),
    commit("l1", null, "Linus"),
    commit("u1", null, null),
  ]),
  // Lead times of 10 and 30.5 hours, and a pull request that was closed without merging.
  github(PULLS, [
    pull(1, "2026-01-01T00:00:00Z", "2026-01-01T10:00:00Z"),
    pull(2, "2026-01-02T00:00:00Z", "2026-01-03T06:30:00Z"),
    pull(3, "2026-01-02T00:00:00Z", null),
  ]),
];

const dependabotAlert = (number: number, severity: string | null, summary: string): Json => ({
  number,
  state: "open",
  html_url: `https://github.com/acme/gadget/security/dependabot/${number}`,
  ...(severity !== null && {
    security_vulnerability: { package: { ecosystem: "npm", name: `package-${number}` }, severity },
  }),
  security_advisory: { summary },
});

const DEPENDABOT = `${REPO}/dependabot/alerts?state=open&per_page=100`;
const CODE_SCANNING = `${REPO}/code-scanning/alerts?state=open&per_page=100`;
const SBOM = `${REPO}/dependency-graph/sbom`;

const PROJECTS: Json = {
  data: {
    repository: {
      projectsV2: {
        nodes: [
          {
            id: "PVT_1",
            title: "Roadmap",
            shortDescription: "What comes next",
            url: "https://github.com/orgs/acme/projects/1",
            closed: false,
            number: 1,
            items: {
              nodes: [
                {
                  id: "PVTI_1",
                  type: "ISSUE",
                  content: { title: "Crash on start", number: 9, state: "OPEN", url: "https://github.com/acme/gadget/issues/9" },
                  fieldValues: {
                    nodes: [
                      {},
                      { text: "Notes", field: { name: "Title" } },
                      { name: "In progress", field: { name: "Status" } },
                      { name: "Later", field: { name: "Status" } },
                    ],
                  },
                },
                {
                  id: "PVTI_2",
                  type: "DRAFT_ISSUE",
                  content: { title: "", body: "Think about it" },
                  fieldValues: { nodes: [{ date: "2026-02-01", field: { name: "Due" } }] },
                },
                { id: "PVTI_3", type: "REDACTED", content: null, fieldValues: { nodes: [] } },
              ],
            },
          },
          {
            id: "PVT_2",
            title: "Done",
            shortDescription: null,
            url: "https://github.com/orgs/acme/projects/2",
            closed: true,
            number: 2,
            items: { nodes: [] },
          },
        ],
      },
    },
  },
};

export const insightCases: ContractCase[] = [
  {
    handler: "GET /api/github/analytics",
    kind: "success",
    name: "the last 30 days",
    path: "/api/github/analytics?owner=acme&repo=gadget",
    upstream: ANALYTICS,
  },
  {
    handler: "GET /api/github/analytics",
    kind: "success",
    name: "the last 7 days",
    path: "/api/github/analytics?owner=acme&repo=gadget&days=7",
    upstream: ANALYTICS,
  },
  {
    handler: "GET /api/github/analytics",
    kind: "signed-out",
    name: "signed out",
    path: "/api/github/analytics?owner=acme&repo=gadget",
  },
  {
    handler: "GET /api/github/analytics",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: "/api/github/analytics?owner=acme&repo=gadget",
    upstream: [hidden(DEPLOYMENTS), hidden(COMMITS), hidden(PULLS)],
  },
  { handler: "GET /api/github/analytics", kind: "bad-input", name: "no repo", path: "/api/github/analytics?owner=acme" },
  {
    handler: "GET /api/github/analytics",
    kind: "bad-input",
    name: "a repo name with a slash",
    path: "/api/github/analytics?owner=acme&repo=gadget%2Fother",
  },
  {
    handler: "GET /api/github/analytics",
    kind: "bad-input",
    name: "days that is not a number",
    path: "/api/github/analytics?owner=acme&repo=gadget&days=many",
  },
  {
    handler: "GET /api/github/security",
    kind: "success",
    name: "alerts by severity, code scanning and the packages",
    path: "/api/github/security?owner=acme&repo=gadget",
    upstream: [
      github(DEPENDABOT, [
        dependabotAlert(1, "high", "Prototype pollution"),
        dependabotAlert(2, "critical", "Remote code execution"),
        dependabotAlert(3, null, "No details"),
        dependabotAlert(4, "high", "Regular expression denial of service"),
      ]),
      github(CODE_SCANNING, [
        {
          number: 5,
          state: "open",
          html_url: "https://github.com/acme/gadget/security/code-scanning/5",
          rule: { id: "js/sql-injection", description: "SQL injection", severity: "error" },
          tool: { name: "CodeQL" },
        },
      ]),
      github(SBOM, {
        sbom: {
          packages: [
            {
              name: "npm:lodash",
              versionInfo: "4.17.20",
              externalRefs: [
                { referenceType: "cpe23Type", referenceLocator: "cpe:2.3:a:lodash" },
                { referenceType: "purl", referenceLocator: "pkg:npm/lodash@4.17.20" },
              ],
            },
            { name: "", externalRefs: [{ referenceType: "purl", referenceLocator: "not-a-purl" }] },
            { name: "com.github.acme:gadget" },
          ],
        },
      }),
    ],
  },
  {
    handler: "GET /api/github/security",
    kind: "success",
    name: "features that are off or closed to the user",
    path: "/api/github/security?owner=acme&repo=gadget",
    upstream: [
      refused(DEPENDABOT),
      hidden(CODE_SCANNING),
      answer("GET", SBOM, { message: "Validation Failed" }, { status: 422 }),
    ],
  },
  {
    handler: "GET /api/github/security",
    kind: "signed-out",
    name: "signed out",
    path: "/api/github/security?owner=acme&repo=gadget",
  },
  {
    handler: "GET /api/github/security",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: "/api/github/security?owner=acme&repo=gadget",
    upstream: [hidden(DEPENDABOT), hidden(CODE_SCANNING), hidden(SBOM)],
  },
  { handler: "GET /api/github/security", kind: "bad-input", name: "no owner", path: "/api/github/security?repo=gadget" },
  {
    handler: "GET /api/github/projects",
    kind: "success",
    name: "the repo's projects, with each item's status",
    path: "/api/github/projects?owner=acme&repo=gadget",
    upstream: [graphql("projectsV2", PROJECTS)],
  },
  {
    handler: "GET /api/github/projects",
    kind: "success",
    name: "a token without the project scope",
    path: "/api/github/projects?owner=acme&repo=gadget",
    upstream: [
      graphql("projectsV2", {
        data: { repository: null },
        errors: [
          {
            type: "INSUFFICIENT_SCOPES",
            message: "Your token has not been granted the required scopes to execute this query. The 'projectsV2' field requires one of the following scopes: ['read:project'].",
          },
        ],
      }),
    ],
  },
  {
    handler: "GET /api/github/projects",
    kind: "signed-out",
    name: "signed out",
    path: "/api/github/projects?owner=acme&repo=gadget",
  },
  {
    handler: "GET /api/github/projects",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: "/api/github/projects?owner=acme&repo=gadget",
    upstream: [
      graphql("projectsV2", {
        data: { repository: null },
        errors: [{ type: "NOT_FOUND", path: ["repository"], message: "Could not resolve to a Repository with the name 'acme/gadget'." }],
      }),
    ],
  },
  { handler: "GET /api/github/projects", kind: "bad-input", name: "no repo", path: "/api/github/projects?owner=acme" },
];
