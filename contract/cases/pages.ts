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
];
