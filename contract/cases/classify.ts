import type { ContractCase } from "../harness/case";

// Classifying a saved repo's commits by hand. The request answers at once and the work
// runs in the background, so each case that starts it waits, with `settled`, until the
// repo's classifier lock is released.

const HANDLER = "POST /api/classify/repo/[owner]/[name]";

/** A row while the repo's classification is still running. */
const running = (repoId: string) => `SELECT 1 FROM ClassifierLock WHERE repoId = '${repoId}'`;

export const classifyCases: ContractCase[] = [
  {
    handler: HANDLER,
    kind: "success",
    name: "a repo with no commits to classify",
    path: "/api/classify/repo/acme/beta",
    settled: running("repo-beta"),
  },
  {
    handler: HANDLER,
    kind: "signed-out",
    name: "signed out",
    path: "/api/classify/repo/acme/beta",
  },
  {
    handler: HANDLER,
    kind: "other-user",
    name: "another user's repo",
    path: "/api/classify/repo/bobs/gamma",
  },
  {
    handler: HANDLER,
    kind: "bad-input",
    name: "a repo that is not saved",
    path: "/api/classify/repo/acme/not-saved",
  },
];

