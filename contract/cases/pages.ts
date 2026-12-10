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
