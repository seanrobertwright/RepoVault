import type { ContractCase } from "../harness/case";
import type { Json } from "../harness/mask";
import type { Stub } from "../harness/upstream";

const github = (path: string, json: Json): Stub => ({
  method: "GET",
  url: `https://api.github.com${path}`,
  reply: { json },
});

/** What GitHub says about something that doesn't exist, or that the user may not see. */
const hidden = (path: string): Stub => ({
  method: "GET",
  url: `https://api.github.com${path}`,
  reply: { status: 404, json: { message: "Not Found" } },
});

const GADGET = "owner=acme&repo=gadget";

/** The endpoints that each load one page of the UI. */
export const pageCases: ContractCase[] = [
  {
    handler: "GET /api/pages/dashboard",
    kind: "success",
    name: "repos by latest activity, with their tags",
    path: "/api/pages/dashboard",
  },
  {
    handler: "GET /api/pages/dashboard",
    kind: "signed-out",
    name: "signed out",
    path: "/api/pages/dashboard",
  },
  {
    handler: "GET /api/pages/dashboard",
    kind: "other-user",
    name: "another user sees only their own",
    as: "user-bob",
    path: "/api/pages/dashboard",
  },
  {
    handler: "GET /api/pages/dashboard",
    kind: "bad-input",
    name: "ignores a parameter asking for another user",
    path: "/api/pages/dashboard?userId=user-bob",
  },

  {
    handler: "GET /api/pages/viewer/new-pull-request",
    kind: "success",
    name: "the branch to merge into",
    path: `/api/pages/viewer/new-pull-request?${GADGET}`,
    upstream: [github("/repos/acme/gadget", { name: "gadget", default_branch: "trunk" })],
  },
  {
    handler: "GET /api/pages/viewer/new-pull-request",
    kind: "signed-out",
    name: "signed out",
    path: `/api/pages/viewer/new-pull-request?${GADGET}`,
  },
  {
    handler: "GET /api/pages/viewer/new-pull-request",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: `/api/pages/viewer/new-pull-request?${GADGET}`,
    upstream: [hidden("/repos/acme/gadget")],
  },
  {
    handler: "GET /api/pages/viewer/new-pull-request",
    kind: "bad-input",
    name: "no repo",
    path: "/api/pages/viewer/new-pull-request?owner=acme",
  },
  {
    handler: "GET /api/pages/viewer/new-pull-request",
    kind: "bad-input",
    name: "a name that no repo can have",
    path: "/api/pages/viewer/new-pull-request?owner=acme&repo=..",
  },

  {
    handler: "GET /api/pages/repos",
    kind: "success",
    name: "repos by latest activity, with their tags",
    path: "/api/pages/repos",
  },
  {
    handler: "GET /api/pages/repos",
    kind: "signed-out",
    name: "signed out",
    path: "/api/pages/repos",
  },
  {
    handler: "GET /api/pages/repos",
    kind: "other-user",
    name: "another user sees only their own",
    as: "user-bob",
    path: "/api/pages/repos",
  },
  {
    handler: "GET /api/pages/repos",
    kind: "bad-input",
    name: "ignores a parameter asking for another user",
    path: "/api/pages/repos?userId=user-bob",
  },

  {
    handler: "GET /api/pages/repos/[id]",
    kind: "success",
    name: "with the tags and collections to choose from",
    path: "/api/pages/repos/repo-alpha",
  },
  {
    handler: "GET /api/pages/repos/[id]",
    kind: "signed-out",
    name: "signed out",
    path: "/api/pages/repos/repo-alpha",
  },
  {
    handler: "GET /api/pages/repos/[id]",
    kind: "other-user",
    name: "another user's",
    path: "/api/pages/repos/repo-bob",
  },
  {
    handler: "GET /api/pages/repos/[id]",
    kind: "bad-input",
    name: "unknown ID",
    path: "/api/pages/repos/missing",
  },

  {
    handler: "GET /api/pages/collections",
    kind: "success",
    name: "last updated first, with repo counts",
    path: "/api/pages/collections",
  },
  {
    handler: "GET /api/pages/collections",
    kind: "signed-out",
    name: "signed out",
    path: "/api/pages/collections",
  },
  {
    handler: "GET /api/pages/collections",
    kind: "other-user",
    name: "another user sees only their own",
    as: "user-bob",
    path: "/api/pages/collections",
  },
  {
    handler: "GET /api/pages/collections",
    kind: "bad-input",
    name: "ignores a parameter asking for another user",
    path: "/api/pages/collections?userId=user-bob",
  },

  {
    handler: "GET /api/pages/collections/[id]",
    kind: "success",
    name: "with its repos and their tags",
    path: "/api/pages/collections/collection-work",
  },
  {
    handler: "GET /api/pages/collections/[id]",
    kind: "success",
    name: "empty",
    path: "/api/pages/collections/collection-later",
  },
  {
    handler: "GET /api/pages/collections/[id]",
    kind: "signed-out",
    name: "signed out",
    path: "/api/pages/collections/collection-work",
  },
  {
    handler: "GET /api/pages/collections/[id]",
    kind: "other-user",
    name: "another user's",
    path: "/api/pages/collections/collection-bob",
  },
  {
    handler: "GET /api/pages/collections/[id]",
    kind: "bad-input",
    name: "unknown ID",
    path: "/api/pages/collections/missing",
  },

  {
    handler: "GET /api/pages/projects",
    kind: "success",
    name: "pinned first, without archived ones",
    path: "/api/pages/projects",
  },
  {
    handler: "GET /api/pages/projects",
    kind: "signed-out",
    name: "signed out",
    path: "/api/pages/projects",
  },
  {
    handler: "GET /api/pages/projects",
    kind: "other-user",
    name: "another user sees only their own",
    as: "user-bob",
    path: "/api/pages/projects",
  },
  {
    handler: "GET /api/pages/projects",
    kind: "bad-input",
    name: "ignores a parameter asking for another user",
    path: "/api/pages/projects?userId=user-bob",
  },

  {
    handler: "GET /api/pages/projects/[id]",
    kind: "success",
    name: "with its repos in order",
    path: "/api/pages/projects/project-site",
  },
  {
    handler: "GET /api/pages/projects/[id]",
    kind: "success",
    name: "empty",
    path: "/api/pages/projects/project-pinned",
  },
  {
    handler: "GET /api/pages/projects/[id]",
    kind: "signed-out",
    name: "signed out",
    path: "/api/pages/projects/project-site",
  },
  {
    handler: "GET /api/pages/projects/[id]",
    kind: "other-user",
    name: "another user's",
    path: "/api/pages/projects/project-bob",
  },
  {
    handler: "GET /api/pages/projects/[id]",
    kind: "bad-input",
    name: "unknown ID",
    path: "/api/pages/projects/missing",
  },

  {
    handler: "GET /api/pages/compare",
    kind: "success",
    name: "repos by stars, and saved comparisons",
    path: "/api/pages/compare",
  },
  {
    handler: "GET /api/pages/compare",
    kind: "signed-out",
    name: "signed out",
    path: "/api/pages/compare",
  },
  {
    handler: "GET /api/pages/compare",
    kind: "other-user",
    name: "another user sees only their own",
    as: "user-bob",
    path: "/api/pages/compare",
  },
  {
    handler: "GET /api/pages/compare",
    kind: "bad-input",
    name: "ignores a parameter asking for another user",
    path: "/api/pages/compare?userId=user-bob",
  },
];
