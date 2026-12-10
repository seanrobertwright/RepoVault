import type { ContractCase } from "../harness/case";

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
];
