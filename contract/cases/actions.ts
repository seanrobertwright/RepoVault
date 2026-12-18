import type { ContractCase } from "../harness/case";
import type { Json } from "../harness/mask";
import type { Stub } from "../harness/upstream";

// GitHub Actions: workflows, runs, jobs, logs, artifacts, runners, environments, manual
// runs, secrets and variables. These handlers pass on what GitHub answers with the
// user's token, so "another user" is a user whom GitHub doesn't let see the repo.
// secrets.test.ts opens a sealed secret with libsodium, and github.test.ts shows what a
// GitHub 401 does.

const REPO = "/repos/acme/gadget";
const GADGET = "owner=acme&repo=gadget";

const stub = (method: string, path: string, reply: Stub["reply"], bodyIncludes?: string): Stub => ({
  method,
  url: path.startsWith("https://") ? path : `https://api.github.com${path}`,
  reply,
  ...(bodyIncludes !== undefined && { bodyIncludes }),
});

const github = (path: string, json: Json) => stub("GET", path, { json });

/** What GitHub says about something that doesn't exist, or that the user may not see. */
const hidden = (path: string, method = "GET") => stub(method, path, { status: 404, json: { message: "Not Found" } });

/** GitHub refuses, without a rate limit. */
const refused = (path: string) =>
  stub("GET", path, { status: 403, json: { message: "Resource not accessible by integration" } });

/** GitHub's answer to a request that changes something and returns nothing. */
const done = (method: string, path: string, bodyIncludes?: string) =>
  stub(method, path, { status: 204 }, bodyIncludes);

/** A redirect to a signed address on another site, which must not get the user's token. */
const SIGNED_LOG = "https://storage.test/logs/7?sig=abc";
const SIGNED_ZIP = "https://storage.test/artifacts/9.zip?sig=abc";
const redirect = (path: string, location: string) => stub("GET", path, { status: 302, headers: { location } });

/** A repo's public key for secrets, as GitHub sends it. The sealed value differs on every run. */
const PUBLIC_KEY = { key_id: "568250167242549743", key: "dh2I7IMEE5Gd/p1NHVbxfmU8jJlAgt9bE3uQoK5u33Q=" };

const WORKFLOW = {
  id: 3,
  name: "CI",
  path: ".github/workflows/ci.yml",
  state: "active",
  html_url: "https://github.com/acme/gadget/blob/main/.github/workflows/ci.yml",
};

const RUN = {
  id: 5,
  name: "CI",
  head_branch: "main",
  head_sha: "c0ffee",
  event: "push",
  status: "completed",
  conclusion: "failure",
  workflow_id: 3,
  run_number: 42,
  created_at: "2026-01-02T09:00:00Z",
  html_url: "https://github.com/acme/gadget/actions/runs/5",
};

const JOB = (id: number, name: string, conclusion: string) => ({
  id,
  run_id: 5,
  name,
  status: "completed",
  conclusion,
  steps: [{ name: "Set up job", status: "completed", conclusion: "success", number: 1 }],
});

const ARTIFACT = { id: 9, name: "coverage", size_in_bytes: 2048, expired: false, created_at: "2026-01-02T09:10:00Z" };

const RUNS = { total_count: 1, workflow_runs: [RUN] };

export const actionsCases: ContractCase[] = [
  {
    handler: "GET /api/github/actions/workflows",
    kind: "success",
    name: "the repo's workflows",
    path: `/api/github/actions/workflows?${GADGET}`,
    upstream: [github(`${REPO}/actions/workflows`, { total_count: 1, workflows: [WORKFLOW] })],
  },
  {
    handler: "GET /api/github/actions/workflows",
    kind: "signed-out",
    name: "signed out",
    path: `/api/github/actions/workflows?${GADGET}`,
  },
  {
    handler: "GET /api/github/actions/workflows",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/actions/workflows?${GADGET}`,
    upstream: [hidden(`${REPO}/actions/workflows`)],
  },
  { handler: "GET /api/github/actions/workflows", kind: "bad-input", name: "no repo", path: "/api/github/actions/workflows?owner=acme" },

  {
    handler: "GET /api/github/actions/runs",
    kind: "success",
    name: "the first page by default",
    path: `/api/github/actions/runs?${GADGET}`,
    upstream: [github(`${REPO}/actions/runs?page=1&per_page=20`, RUNS)],
  },
  {
    handler: "GET /api/github/actions/runs",
    kind: "success",
    name: "one workflow's runs, filtered",
    path: `/api/github/actions/runs?${GADGET}&workflow_id=3&branch=feature%2F1&event=push&status=failure&page=2&per_page=5`,
    upstream: [
      github(`${REPO}/actions/workflows/3/runs?page=2&per_page=5&branch=feature%2F1&event=push&status=failure`, RUNS),
    ],
  },
  { handler: "GET /api/github/actions/runs", kind: "signed-out", name: "signed out", path: `/api/github/actions/runs?${GADGET}` },
  {
    handler: "GET /api/github/actions/runs",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/actions/runs?${GADGET}`,
    upstream: [hidden(`${REPO}/actions/runs?page=1&per_page=20`)],
  },
  { handler: "GET /api/github/actions/runs", kind: "bad-input", name: "no owner", path: "/api/github/actions/runs?repo=gadget" },
  {
    handler: "GET /api/github/actions/runs",
    kind: "bad-input",
    name: "a page that is not a number",
    path: `/api/github/actions/runs?${GADGET}&page=two`,
    upstream: [github(`${REPO}/actions/runs?page=NaN&per_page=20`, RUNS)],
  },

  {
    handler: "GET /api/github/actions/runs/[runId]",
    kind: "success",
    name: "a run",
    path: `/api/github/actions/runs/5?${GADGET}`,
    upstream: [github(`${REPO}/actions/runs/5`, RUN)],
  },
  { handler: "GET /api/github/actions/runs/[runId]", kind: "signed-out", name: "signed out", path: `/api/github/actions/runs/5?${GADGET}` },
  {
    handler: "GET /api/github/actions/runs/[runId]",
    kind: "other-user",
    name: "a run that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/actions/runs/5?${GADGET}`,
    upstream: [hidden(`${REPO}/actions/runs/5`)],
  },
  { handler: "GET /api/github/actions/runs/[runId]", kind: "bad-input", name: "no repo", path: "/api/github/actions/runs/5?owner=acme" },
  {
    handler: "GET /api/github/actions/runs/[runId]",
    kind: "bad-input",
    name: "a run ID that is not a number",
    path: `/api/github/actions/runs/latest?${GADGET}`,
    upstream: [hidden(`${REPO}/actions/runs/NaN`)],
  },

  {
    handler: "POST /api/github/actions/runs/[runId]",
    kind: "success",
    name: "runs it again",
    path: `/api/github/actions/runs/5?${GADGET}`,
    json: { action: "rerun" },
    upstream: [stub("POST", `${REPO}/actions/runs/5/rerun`, { status: 201, json: {} })],
  },
  {
    handler: "POST /api/github/actions/runs/[runId]",
    kind: "success",
    name: "runs the failed jobs again",
    path: `/api/github/actions/runs/5?${GADGET}`,
    json: { action: "rerun-failed" },
    upstream: [stub("POST", `${REPO}/actions/runs/5/rerun-failed-jobs`, { status: 201, json: {} })],
  },
  {
    handler: "POST /api/github/actions/runs/[runId]",
    kind: "success",
    name: "cancels it",
    path: `/api/github/actions/runs/5?${GADGET}`,
    json: { action: "cancel" },
    upstream: [stub("POST", `${REPO}/actions/runs/5/cancel`, { status: 202, json: {} })],
  },
  {
    handler: "POST /api/github/actions/runs/[runId]",
    kind: "success",
    name: "runs it again without a body",
    path: `/api/github/actions/runs/5?${GADGET}`,
    upstream: [stub("POST", `${REPO}/actions/runs/5/rerun`, { status: 201, json: {} })],
  },
  {
    handler: "POST /api/github/actions/runs/[runId]",
    kind: "signed-out",
    name: "signed out",
    path: `/api/github/actions/runs/5?${GADGET}`,
    json: { action: "cancel" },
  },
  {
    handler: "POST /api/github/actions/runs/[runId]",
    kind: "other-user",
    name: "a run that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/actions/runs/5?${GADGET}`,
    json: { action: "cancel" },
    upstream: [hidden(`${REPO}/actions/runs/5/cancel`, "POST")],
  },
  {
    handler: "POST /api/github/actions/runs/[runId]",
    kind: "bad-input",
    name: "no repo",
    path: "/api/github/actions/runs/5?owner=acme",
    json: { action: "cancel" },
  },
  {
    handler: "POST /api/github/actions/runs/[runId]",
    kind: "bad-input",
    name: "a run that has finished cannot be cancelled",
    path: `/api/github/actions/runs/5?${GADGET}`,
    json: { action: "cancel" },
    upstream: [
      stub("POST", `${REPO}/actions/runs/5/cancel`, {
        status: 409,
        json: { message: "Cannot cancel a workflow run that is completed." },
      }),
    ],
  },
  {
    handler: "POST /api/github/actions/runs/[runId]",
    kind: "bad-input",
    name: "an action that is not known",
    path: `/api/github/actions/runs/5?${GADGET}`,
    json: { action: "delete" },
    upstream: [stub("POST", `${REPO}/actions/runs/5/rerun`, { status: 201, json: {} })],
  },

  {
    handler: "GET /api/github/actions/runs/[runId]/jobs",
    kind: "success",
    name: "the jobs from every page",
    path: `/api/github/actions/runs/5/jobs?${GADGET}`,
    upstream: [
      stub("GET", `${REPO}/actions/runs/5/jobs?per_page=100`, {
        json: { total_count: 2, jobs: [JOB(11, "build", "success")] },
        headers: { link: `<https://api.github.com${REPO}/actions/runs/5/jobs?per_page=100&page=2>; rel="next"` },
      }),
      github(`${REPO}/actions/runs/5/jobs?per_page=100&page=2`, { total_count: 2, jobs: [JOB(12, "test", "failure")] }),
    ],
  },
  {
    handler: "GET /api/github/actions/runs/[runId]/jobs",
    kind: "signed-out",
    name: "signed out",
    path: `/api/github/actions/runs/5/jobs?${GADGET}`,
  },
  {
    handler: "GET /api/github/actions/runs/[runId]/jobs",
    kind: "other-user",
    name: "a run that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/actions/runs/5/jobs?${GADGET}`,
    upstream: [hidden(`${REPO}/actions/runs/5/jobs?per_page=100`)],
  },
  {
    handler: "GET /api/github/actions/runs/[runId]/jobs",
    kind: "bad-input",
    name: "no owner",
    path: "/api/github/actions/runs/5/jobs?repo=gadget",
  },

  {
    handler: "GET /api/github/actions/runs/[runId]/artifacts",
    kind: "success",
    name: "the run's artifacts",
    path: `/api/github/actions/runs/5/artifacts?${GADGET}`,
    upstream: [github(`${REPO}/actions/runs/5/artifacts`, { total_count: 1, artifacts: [ARTIFACT] })],
  },
  {
    handler: "GET /api/github/actions/runs/[runId]/artifacts",
    kind: "signed-out",
    name: "signed out",
    path: `/api/github/actions/runs/5/artifacts?${GADGET}`,
  },
  {
    handler: "GET /api/github/actions/runs/[runId]/artifacts",
    kind: "other-user",
    name: "a run that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/actions/runs/5/artifacts?${GADGET}`,
    upstream: [hidden(`${REPO}/actions/runs/5/artifacts`)],
  },
  {
    handler: "GET /api/github/actions/runs/[runId]/artifacts",
    kind: "bad-input",
    name: "no repo",
    path: "/api/github/actions/runs/5/artifacts?owner=acme",
  },

  {
    handler: "GET /api/github/actions/jobs/[jobId]/logs",
    kind: "success",
    name: "the whole log",
    path: `/api/github/actions/jobs/7/logs?${GADGET}`,
    upstream: [
      redirect(`${REPO}/actions/jobs/7/logs`, SIGNED_LOG),
      stub("GET", SIGNED_LOG, { text: "one\ntwo\nthree\n" }),
    ],
  },
  {
    handler: "GET /api/github/actions/jobs/[jobId]/logs",
    kind: "success",
    name: "the last lines",
    path: `/api/github/actions/jobs/7/logs?${GADGET}&tail=2`,
    upstream: [
      redirect(`${REPO}/actions/jobs/7/logs`, SIGNED_LOG),
      stub("GET", SIGNED_LOG, { text: "one\ntwo\nthree" }),
    ],
  },
  {
    handler: "GET /api/github/actions/jobs/[jobId]/logs",
    kind: "signed-out",
    name: "signed out",
    path: `/api/github/actions/jobs/7/logs?${GADGET}`,
  },
  {
    handler: "GET /api/github/actions/jobs/[jobId]/logs",
    kind: "other-user",
    name: "a job that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/actions/jobs/7/logs?${GADGET}`,
    upstream: [hidden(`${REPO}/actions/jobs/7/logs`)],
  },
  {
    handler: "GET /api/github/actions/jobs/[jobId]/logs",
    kind: "bad-input",
    name: "no repo",
    path: "/api/github/actions/jobs/7/logs?owner=acme",
  },
  {
    handler: "GET /api/github/actions/jobs/[jobId]/logs",
    kind: "bad-input",
    name: "a log that the other site refuses",
    path: `/api/github/actions/jobs/7/logs?${GADGET}`,
    upstream: [
      redirect(`${REPO}/actions/jobs/7/logs`, SIGNED_LOG),
      stub("GET", SIGNED_LOG, { status: 403, text: "<Error>Expired</Error>" }),
    ],
  },

  {
    handler: "GET /api/github/actions/artifacts/[artifactId]",
    kind: "success",
    name: "the signed address of the zip",
    path: `/api/github/actions/artifacts/9?${GADGET}`,
    upstream: [redirect(`${REPO}/actions/artifacts/9/zip`, SIGNED_ZIP)],
  },
  {
    handler: "GET /api/github/actions/artifacts/[artifactId]",
    kind: "signed-out",
    name: "signed out",
    path: `/api/github/actions/artifacts/9?${GADGET}`,
  },
  {
    handler: "GET /api/github/actions/artifacts/[artifactId]",
    kind: "other-user",
    name: "an artifact that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/actions/artifacts/9?${GADGET}`,
    upstream: [hidden(`${REPO}/actions/artifacts/9/zip`)],
  },
  {
    handler: "GET /api/github/actions/artifacts/[artifactId]",
    kind: "bad-input",
    name: "no owner",
    path: "/api/github/actions/artifacts/9?repo=gadget",
  },
  {
    handler: "GET /api/github/actions/artifacts/[artifactId]",
    kind: "bad-input",
    name: "an expired artifact",
    path: `/api/github/actions/artifacts/9?${GADGET}`,
    upstream: [stub("GET", `${REPO}/actions/artifacts/9/zip`, { status: 410, json: { message: "Artifact has expired" } })],
  },

  {
    handler: "POST /api/github/actions/dispatch",
    kind: "success",
    name: "a manual run with inputs",
    path: "/api/github/actions/dispatch",
    json: { owner: "acme", repo: "gadget", workflow_id: "3", ref: "main", inputs: { level: "debug" } },
    upstream: [done("POST", `${REPO}/actions/workflows/3/dispatches`, '{"ref":"main","inputs":{"level":"debug"}}')],
  },
  {
    handler: "POST /api/github/actions/dispatch",
    kind: "success",
    name: "a manual run without inputs",
    path: "/api/github/actions/dispatch",
    json: { owner: "acme", repo: "gadget", workflow_id: 3, ref: "feature/1" },
    upstream: [done("POST", `${REPO}/actions/workflows/3/dispatches`, '{"ref":"feature/1","inputs":{}}')],
  },
  {
    handler: "POST /api/github/actions/dispatch",
    kind: "signed-out",
    name: "signed out",
    path: "/api/github/actions/dispatch",
    json: { owner: "acme", repo: "gadget", workflow_id: "3", ref: "main" },
  },
  {
    handler: "POST /api/github/actions/dispatch",
    kind: "other-user",
    name: "a workflow that GitHub hides from the user",
    as: "user-bob",
    path: "/api/github/actions/dispatch",
    json: { owner: "acme", repo: "gadget", workflow_id: "3", ref: "main" },
    upstream: [hidden(`${REPO}/actions/workflows/3/dispatches`, "POST")],
  },
  {
    handler: "POST /api/github/actions/dispatch",
    kind: "bad-input",
    name: "no ref",
    path: "/api/github/actions/dispatch",
    json: { owner: "acme", repo: "gadget", workflow_id: "3" },
  },
  {
    handler: "POST /api/github/actions/dispatch",
    kind: "bad-input",
    name: "inputs that the workflow does not take",
    path: "/api/github/actions/dispatch",
    json: { owner: "acme", repo: "gadget", workflow_id: "3", ref: "main", inputs: { colour: "red" } },
    upstream: [
      stub("POST", `${REPO}/actions/workflows/3/dispatches`, {
        status: 422,
        json: { message: 'Unexpected inputs provided: ["colour"]' },
      }),
    ],
  },
  {
    handler: "POST /api/github/actions/dispatch",
    kind: "bad-input",
    name: "malformed JSON",
    path: "/api/github/actions/dispatch",
    text: "{",
  },

  {
    handler: "GET /api/github/actions/environments",
    kind: "success",
    name: "the repo's environments",
    path: `/api/github/actions/environments?${GADGET}`,
    upstream: [
      github(`${REPO}/environments`, { total_count: 1, environments: [{ id: 21, name: "production", protection_rules: [] }] }),
    ],
  },
  {
    handler: "GET /api/github/actions/environments",
    kind: "signed-out",
    name: "signed out",
    path: `/api/github/actions/environments?${GADGET}`,
  },
  {
    handler: "GET /api/github/actions/environments",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/actions/environments?${GADGET}`,
    upstream: [hidden(`${REPO}/environments`)],
  },
  {
    handler: "GET /api/github/actions/environments",
    kind: "bad-input",
    name: "no repo",
    path: "/api/github/actions/environments?owner=acme",
  },

  {
    handler: "GET /api/github/actions/runners",
    kind: "success",
    name: "the repo's runners",
    path: `/api/github/actions/runners?${GADGET}`,
    upstream: [
      github(`${REPO}/actions/runners`, {
        total_count: 1,
        runners: [{ id: 31, name: "build-box", os: "Linux", status: "online", busy: false, labels: [{ name: "self-hosted" }] }],
      }),
    ],
  },
  {
    handler: "GET /api/github/actions/runners",
    kind: "signed-out",
    name: "signed out",
    path: `/api/github/actions/runners?${GADGET}`,
  },
  {
    handler: "GET /api/github/actions/runners",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/actions/runners?${GADGET}`,
    upstream: [hidden(`${REPO}/actions/runners`)],
  },
  {
    handler: "GET /api/github/actions/runners",
    kind: "other-user",
    name: "a repo whose runners GitHub refuses to show the user",
    as: "user-bob",
    path: `/api/github/actions/runners?${GADGET}`,
    upstream: [refused(`${REPO}/actions/runners`)],
  },
  { handler: "GET /api/github/actions/runners", kind: "bad-input", name: "no owner", path: "/api/github/actions/runners?repo=gadget" },

  {
    handler: "GET /api/github/actions/secrets",
    kind: "success",
    name: "the names of the repo's secrets",
    path: `/api/github/actions/secrets?${GADGET}`,
    upstream: [
      github(`${REPO}/actions/secrets`, {
        total_count: 1,
        secrets: [{ name: "DEPLOY_KEY", created_at: "2026-01-02T09:00:00Z", updated_at: "2026-01-03T09:00:00Z" }],
      }),
    ],
  },
  { handler: "GET /api/github/actions/secrets", kind: "signed-out", name: "signed out", path: `/api/github/actions/secrets?${GADGET}` },
  {
    handler: "GET /api/github/actions/secrets",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/actions/secrets?${GADGET}`,
    upstream: [hidden(`${REPO}/actions/secrets`)],
  },
  {
    handler: "GET /api/github/actions/secrets",
    kind: "other-user",
    name: "a repo whose secrets GitHub refuses to show the user",
    as: "user-bob",
    path: `/api/github/actions/secrets?${GADGET}`,
    upstream: [refused(`${REPO}/actions/secrets`)],
  },
  { handler: "GET /api/github/actions/secrets", kind: "bad-input", name: "no repo", path: "/api/github/actions/secrets?owner=acme" },

  {
    handler: "PUT /api/github/actions/secrets",
    kind: "success",
    name: "sealed with the repo's public key",
    path: "/api/github/actions/secrets",
    json: { owner: "acme", repo: "gadget", name: "DEPLOY_KEY", value: "hunter2" },
    upstream: [
      github(`${REPO}/actions/secrets/public-key`, PUBLIC_KEY),
      stub("PUT", `${REPO}/actions/secrets/DEPLOY_KEY`, { status: 201, json: {} }, `"key_id":"${PUBLIC_KEY.key_id}"`),
    ],
  },
  {
    handler: "PUT /api/github/actions/secrets",
    kind: "signed-out",
    name: "signed out",
    path: "/api/github/actions/secrets",
    json: { owner: "acme", repo: "gadget", name: "DEPLOY_KEY", value: "hunter2" },
  },
  {
    handler: "PUT /api/github/actions/secrets",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: "/api/github/actions/secrets",
    json: { owner: "acme", repo: "gadget", name: "DEPLOY_KEY", value: "hunter2" },
    upstream: [hidden(`${REPO}/actions/secrets/public-key`)],
  },
  {
    handler: "PUT /api/github/actions/secrets",
    kind: "bad-input",
    name: "no value",
    path: "/api/github/actions/secrets",
    json: { owner: "acme", repo: "gadget", name: "DEPLOY_KEY", value: "" },
  },
  {
    handler: "PUT /api/github/actions/secrets",
    kind: "bad-input",
    name: "malformed JSON",
    path: "/api/github/actions/secrets",
    text: "{",
  },

  {
    handler: "DELETE /api/github/actions/secrets",
    kind: "success",
    name: "deletes it",
    path: `/api/github/actions/secrets?${GADGET}&name=DEPLOY_KEY`,
    upstream: [done("DELETE", `${REPO}/actions/secrets/DEPLOY_KEY`)],
  },
  {
    handler: "DELETE /api/github/actions/secrets",
    kind: "signed-out",
    name: "signed out",
    path: `/api/github/actions/secrets?${GADGET}&name=DEPLOY_KEY`,
  },
  {
    handler: "DELETE /api/github/actions/secrets",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/actions/secrets?${GADGET}&name=DEPLOY_KEY`,
    upstream: [hidden(`${REPO}/actions/secrets/DEPLOY_KEY`, "DELETE")],
  },
  { handler: "DELETE /api/github/actions/secrets", kind: "bad-input", name: "no name", path: `/api/github/actions/secrets?${GADGET}` },

  {
    handler: "GET /api/github/actions/variables",
    kind: "success",
    name: "the repo's variables",
    path: `/api/github/actions/variables?${GADGET}`,
    upstream: [
      github(`${REPO}/actions/variables`, {
        total_count: 1,
        variables: [{ name: "COLOUR", value: "blue", created_at: "2026-01-02T09:00:00Z", updated_at: "2026-01-03T09:00:00Z" }],
      }),
    ],
  },
  { handler: "GET /api/github/actions/variables", kind: "signed-out", name: "signed out", path: `/api/github/actions/variables?${GADGET}` },
  {
    handler: "GET /api/github/actions/variables",
    kind: "other-user",
    name: "a repo whose variables GitHub refuses to show the user",
    as: "user-bob",
    path: `/api/github/actions/variables?${GADGET}`,
    upstream: [refused(`${REPO}/actions/variables`)],
  },
  { handler: "GET /api/github/actions/variables", kind: "bad-input", name: "no owner", path: "/api/github/actions/variables?repo=gadget" },

  {
    handler: "POST /api/github/actions/variables",
    kind: "success",
    name: "creates one",
    path: "/api/github/actions/variables",
    json: { owner: "acme", repo: "gadget", name: "COLOUR", value: "blue" },
    upstream: [stub("POST", `${REPO}/actions/variables`, { status: 201, json: {} }, '{"name":"COLOUR","value":"blue"}')],
  },
  {
    handler: "POST /api/github/actions/variables",
    kind: "success",
    name: "with an empty value",
    path: "/api/github/actions/variables",
    json: { owner: "acme", repo: "gadget", name: "COLOUR", value: "" },
    upstream: [stub("POST", `${REPO}/actions/variables`, { status: 201, json: {} }, '{"name":"COLOUR","value":""}')],
  },
  {
    handler: "POST /api/github/actions/variables",
    kind: "signed-out",
    name: "signed out",
    path: "/api/github/actions/variables",
    json: { owner: "acme", repo: "gadget", name: "COLOUR", value: "blue" },
  },
  {
    handler: "POST /api/github/actions/variables",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: "/api/github/actions/variables",
    json: { owner: "acme", repo: "gadget", name: "COLOUR", value: "blue" },
    upstream: [hidden(`${REPO}/actions/variables`, "POST")],
  },
  {
    handler: "POST /api/github/actions/variables",
    kind: "bad-input",
    name: "no value",
    path: "/api/github/actions/variables",
    json: { owner: "acme", repo: "gadget", name: "COLOUR" },
  },
  {
    handler: "POST /api/github/actions/variables",
    kind: "bad-input",
    name: "a name that is already used",
    path: "/api/github/actions/variables",
    json: { owner: "acme", repo: "gadget", name: "COLOUR", value: "blue" },
    upstream: [stub("POST", `${REPO}/actions/variables`, { status: 409, json: { message: "Already exists - Variable already exists" } })],
  },

  {
    handler: "PATCH /api/github/actions/variables",
    kind: "success",
    name: "changes its value",
    path: "/api/github/actions/variables",
    json: { owner: "acme", repo: "gadget", name: "COLOUR", value: "green" },
    upstream: [done("PATCH", `${REPO}/actions/variables/COLOUR`, '"value":"green"')],
  },
  {
    handler: "PATCH /api/github/actions/variables",
    kind: "signed-out",
    name: "signed out",
    path: "/api/github/actions/variables",
    json: { owner: "acme", repo: "gadget", name: "COLOUR", value: "green" },
  },
  {
    handler: "PATCH /api/github/actions/variables",
    kind: "other-user",
    name: "a variable that GitHub hides from the user",
    as: "user-bob",
    path: "/api/github/actions/variables",
    json: { owner: "acme", repo: "gadget", name: "COLOUR", value: "green" },
    upstream: [hidden(`${REPO}/actions/variables/COLOUR`, "PATCH")],
  },
  {
    handler: "PATCH /api/github/actions/variables",
    kind: "bad-input",
    name: "no name",
    path: "/api/github/actions/variables",
    json: { owner: "acme", repo: "gadget", value: "green" },
  },

  {
    handler: "DELETE /api/github/actions/variables",
    kind: "success",
    name: "deletes it",
    path: `/api/github/actions/variables?${GADGET}&name=COLOUR`,
    upstream: [done("DELETE", `${REPO}/actions/variables/COLOUR`)],
  },
  {
    handler: "DELETE /api/github/actions/variables",
    kind: "signed-out",
    name: "signed out",
    path: `/api/github/actions/variables?${GADGET}&name=COLOUR`,
  },
  {
    handler: "DELETE /api/github/actions/variables",
    kind: "other-user",
    name: "a variable that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/actions/variables?${GADGET}&name=COLOUR`,
    upstream: [hidden(`${REPO}/actions/variables/COLOUR`, "DELETE")],
  },
  {
    handler: "DELETE /api/github/actions/variables",
    kind: "bad-input",
    name: "no name",
    path: `/api/github/actions/variables?${GADGET}`,
  },
];
