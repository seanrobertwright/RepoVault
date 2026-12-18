import type { ContractCase } from "../harness/case";
import type { Json } from "../harness/mask";
import type { Stub } from "../harness/upstream";

// Managing a repo on GitHub from RepoVault: its settings, collaborators and branch
// protection, creating a branch, saving and deleting a file, and forking, syncing a fork
// and starring. Each handler passes on what GitHub answers to the user's token, so
// "another user" is a user whom GitHub doesn't let see or change the repo. Every case
// that changes something at GitHub names the exact JSON body it expects GitHub to get.

const base64 = (text: string) => Buffer.from(text).toString("base64");

const DOCS = "https://docs.github.com/rest";

/** A request to GitHub's REST API, its answer, and the JSON body it must carry. */
const github = (method: string, path: string, reply: Stub["reply"], body?: Json): Stub => ({
  method,
  url: `https://api.github.com${path}`,
  ...(body !== undefined && { body }),
  reply,
});

const json = (value: Json, status = 200): Stub["reply"] => ({ status, json: value });
const noContent: Stub["reply"] = { status: 204 };

/** GitHub refuses a token that lacks a right, with the link GitHub adds to its message. */
const refusal = (message: string, docs: string): Stub["reply"] => ({
  status: 403,
  json: { message, documentation_url: `${DOCS}/${docs}` },
});

const hidden: Stub["reply"] = { status: 404, json: { message: "Not Found", documentation_url: `${DOCS}/repos` } };

/** GitHub no longer accepts the token: RepoVault forgets it. */
const tokenRefused: Stub["reply"] = { status: 401, json: { message: "Bad credentials", documentation_url: DOCS } };

/** GitHub's primary rate limit, with a reset that has passed. */
const rateLimited: Stub["reply"] = {
  status: 403,
  headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1700000000" },
  json: { message: "API rate limit exceeded for user ID 101." },
};

const SETTINGS = {
  id: 7,
  name: "gadget",
  full_name: "acme/gadget",
  owner: { login: "acme" },
  private: false,
  description: "A useful gadget",
  homepage: "",
  has_issues: true,
  has_projects: false,
  has_wiki: true,
  default_branch: "trunk",
  allow_squash_merge: true,
  allow_merge_commit: false,
  allow_rebase_merge: true,
  delete_branch_on_merge: true,
  archived: false,
};

/** What the General settings form sends, apart from owner and repo. */
const SETTINGS_FORM = {
  name: "gadget",
  description: "A more useful gadget",
  homepage: "https://gadget.example",
  private: true,
  has_issues: true,
  has_projects: false,
  has_wiki: false,
  default_branch: "trunk",
  allow_squash_merge: true,
  allow_merge_commit: false,
  allow_rebase_merge: false,
  delete_branch_on_merge: true,
};

const collaborator = (id: number, login: string, role: string) => ({
  id,
  login,
  avatar_url: `https://avatars.githubusercontent.com/u/${id}`,
  role_name: role,
  permissions: { admin: role === "admin", maintain: role === "admin", push: true, triage: true, pull: true },
});

const RULES = {
  url: "https://api.github.com/repos/acme/gadget/branches/trunk/protection",
  required_status_checks: { strict: true, contexts: ["ci-ok"] },
  enforce_admins: { enabled: true },
  required_pull_request_reviews: {
    required_approving_review_count: 1,
    dismiss_stale_reviews: true,
    require_code_owner_reviews: false,
  },
  allow_force_pushes: { enabled: false },
  allow_deletions: { enabled: false },
  required_linear_history: { enabled: true },
  required_signatures: { enabled: false },
};

/** The rules as GitHub's "Update branch protection" takes them. */
const NEW_RULES = {
  required_status_checks: { strict: true, contexts: ["ci-ok"] },
  enforce_admins: true,
  required_pull_request_reviews: { required_approving_review_count: 1, dismiss_stale_reviews: true },
  restrictions: null,
  required_linear_history: true,
};

const FILE_PATH = "docs/a #1.md";
const FILE_URL = "/repos/acme/gadget/contents/docs%2Fa%20%231.md";

const SAVED_FILE = {
  content: {
    name: "a #1.md",
    path: FILE_PATH,
    sha: "new-file-sha",
    size: 5,
    html_url: "https://github.com/acme/gadget/blob/feature/1/docs/a%20%231.md",
  },
  commit: {
    sha: "commit-sha",
    message: "Update the docs",
    author: { name: "Ada", email: "ada@example.com", date: "2026-01-02T09:00:00Z" },
    html_url: "https://github.com/acme/gadget/commit/commit-sha",
  },
};

const GADGET = "owner=acme&repo=gadget";

const settingsCases: ContractCase[] = [
  {
    handler: "GET /api/github/repos/settings",
    kind: "success",
    name: "the repo's settings as GitHub sends them",
    path: `/api/github/repos/settings?${GADGET}`,
    upstream: [github("GET", "/repos/acme/gadget", json(SETTINGS))],
  },
  { handler: "GET /api/github/repos/settings", kind: "signed-out", name: "signed out", path: `/api/github/repos/settings?${GADGET}` },
  {
    handler: "GET /api/github/repos/settings",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: `/api/github/repos/settings?${GADGET}`,
    upstream: [github("GET", "/repos/acme/gadget", hidden)],
  },
  {
    handler: "GET /api/github/repos/settings",
    kind: "other-user",
    name: "a repo that GitHub refuses to show the user",
    as: "user-bob",
    path: `/api/github/repos/settings?${GADGET}`,
    upstream: [github("GET", "/repos/acme/gadget", refusal("Resource not accessible by integration", "repos/repos#get-a-repository"))],
  },
  { handler: "GET /api/github/repos/settings", kind: "bad-input", name: "no repo", path: "/api/github/repos/settings?owner=acme" },

  {
    handler: "PATCH /api/github/repos/settings",
    kind: "success",
    name: "changes the settings the form sends",
    path: "/api/github/repos/settings",
    json: { owner: "acme", repo: "gadget", ...SETTINGS_FORM },
    upstream: [github("PATCH", "/repos/acme/gadget", json({ ...SETTINGS, ...SETTINGS_FORM }), SETTINGS_FORM)],
  },
  {
    handler: "PATCH /api/github/repos/settings",
    kind: "success",
    name: "archives the repo",
    path: "/api/github/repos/settings",
    json: { owner: "acme", repo: "gadget", archived: true },
    upstream: [github("PATCH", "/repos/acme/gadget", json({ ...SETTINGS, archived: true }), { archived: true })],
  },
  {
    handler: "PATCH /api/github/repos/settings",
    kind: "signed-out",
    name: "signed out",
    path: "/api/github/repos/settings",
    json: { owner: "acme", repo: "gadget", archived: true },
  },
  {
    handler: "PATCH /api/github/repos/settings",
    kind: "other-user",
    name: "a repo whose settings the user may not change",
    as: "user-bob",
    path: "/api/github/repos/settings",
    json: { owner: "acme", repo: "gadget", archived: true },
    upstream: [
      github("PATCH", "/repos/acme/gadget", refusal("Must have admin rights to Repository.", "repos/repos#update-a-repository"), {
        archived: true,
      }),
    ],
  },
  {
    handler: "PATCH /api/github/repos/settings",
    kind: "bad-input",
    name: "no owner",
    path: "/api/github/repos/settings",
    json: { repo: "gadget", archived: true },
  },
  {
    handler: "PATCH /api/github/repos/settings",
    kind: "bad-input",
    name: "a name that GitHub refuses",
    path: "/api/github/repos/settings",
    json: { owner: "acme", repo: "gadget", name: "gadget?" },
    upstream: [
      github(
        "PATCH",
        "/repos/acme/gadget",
        json({ message: "Validation Failed", errors: [{ resource: "Repository", code: "custom", field: "name" }] }, 422),
        { name: "gadget?" },
      ),
    ],
  },
  {
    handler: "PATCH /api/github/repos/settings",
    kind: "bad-input",
    name: "a setting that the settings forms don't send",
    path: "/api/github/repos/settings",
    json: { owner: "acme", repo: "gadget", visibility: "internal" },
    upstream: [github("PATCH", "/repos/acme/gadget", json({ ...SETTINGS, visibility: "internal" }), { visibility: "internal" })],
  },
  {
    handler: "PATCH /api/github/repos/settings",
    kind: "bad-input",
    name: "a token that GitHub no longer accepts",
    path: "/api/github/repos/settings",
    json: { owner: "acme", repo: "gadget", archived: true },
    upstream: [github("PATCH", "/repos/acme/gadget", tokenRefused, { archived: true })],
  },

  {
    handler: "DELETE /api/github/repos/settings",
    kind: "success",
    name: "deletes the repo",
    path: `/api/github/repos/settings?${GADGET}`,
    upstream: [github("DELETE", "/repos/acme/gadget", noContent)],
  },
  { handler: "DELETE /api/github/repos/settings", kind: "signed-out", name: "signed out", path: `/api/github/repos/settings?${GADGET}` },
  {
    handler: "DELETE /api/github/repos/settings",
    kind: "other-user",
    name: "a repo the user may not delete",
    as: "user-bob",
    path: `/api/github/repos/settings?${GADGET}`,
    upstream: [github("DELETE", "/repos/acme/gadget", refusal("Must have admin rights to Repository.", "repos/repos#delete-a-repository"))],
  },
  { handler: "DELETE /api/github/repos/settings", kind: "bad-input", name: "no repo", path: "/api/github/repos/settings?owner=acme" },
];

const collaboratorCases: ContractCase[] = [
  {
    handler: "GET /api/github/repos/collaborators",
    kind: "success",
    name: "the collaborators",
    path: `/api/github/repos/collaborators?${GADGET}`,
    upstream: [
      github("GET", "/repos/acme/gadget/collaborators?per_page=100", json([collaborator(101, "ada", "admin"), collaborator(102, "bob", "write")])),
    ],
  },
  {
    handler: "GET /api/github/repos/collaborators",
    kind: "success",
    name: "collaborators on a second page",
    path: `/api/github/repos/collaborators?${GADGET}`,
    upstream: [
      github("GET", "/repos/acme/gadget/collaborators?per_page=100", {
        status: 200,
        headers: { link: '<https://api.github.com/repos/acme/gadget/collaborators?per_page=100&page=2>; rel="next"' },
        json: [collaborator(101, "ada", "admin")],
      }),
      github("GET", "/repos/acme/gadget/collaborators?per_page=100&page=2", json([collaborator(103, "cy", "read")])),
    ],
  },
  { handler: "GET /api/github/repos/collaborators", kind: "signed-out", name: "signed out", path: `/api/github/repos/collaborators?${GADGET}` },
  {
    handler: "GET /api/github/repos/collaborators",
    kind: "other-user",
    name: "a repo whose collaborators the user may not see",
    as: "user-bob",
    path: `/api/github/repos/collaborators?${GADGET}`,
    upstream: [
      github(
        "GET",
        "/repos/acme/gadget/collaborators?per_page=100",
        refusal("Must have push access to view repository collaborators.", "collaborators/collaborators#list-repository-collaborators"),
      ),
    ],
  },
  { handler: "GET /api/github/repos/collaborators", kind: "bad-input", name: "no repo", path: "/api/github/repos/collaborators?owner=acme" },

  {
    handler: "PUT /api/github/repos/collaborators",
    kind: "success",
    name: "invites a user with the permission chosen",
    path: "/api/github/repos/collaborators",
    json: { owner: "acme", repo: "gadget", username: "bob", permission: "maintain" },
    upstream: [
      github("PUT", "/repos/acme/gadget/collaborators/bob", json({ id: 1, invitee: { login: "bob" }, permissions: "maintain" }, 201), {
        permission: "maintain",
      }),
    ],
  },
  {
    handler: "PUT /api/github/repos/collaborators",
    kind: "success",
    name: "gives push to a member without a permission",
    path: "/api/github/repos/collaborators",
    json: { owner: "acme", repo: "gadget", username: "bob" },
    upstream: [github("PUT", "/repos/acme/gadget/collaborators/bob", noContent, { permission: "push" })],
  },
  {
    handler: "PUT /api/github/repos/collaborators",
    kind: "signed-out",
    name: "signed out",
    path: "/api/github/repos/collaborators",
    json: { owner: "acme", repo: "gadget", username: "bob" },
  },
  {
    handler: "PUT /api/github/repos/collaborators",
    kind: "other-user",
    name: "a repo the user may not add people to",
    as: "user-bob",
    path: "/api/github/repos/collaborators",
    json: { owner: "acme", repo: "gadget", username: "cy", permission: "pull" },
    upstream: [
      github(
        "PUT",
        "/repos/acme/gadget/collaborators/cy",
        refusal("Must have admin rights to Repository.", "collaborators/collaborators#add-a-repository-collaborator"),
        { permission: "pull" },
      ),
    ],
  },
  {
    handler: "PUT /api/github/repos/collaborators",
    kind: "bad-input",
    name: "no username",
    path: "/api/github/repos/collaborators",
    json: { owner: "acme", repo: "gadget", permission: "push" },
  },

  {
    handler: "DELETE /api/github/repos/collaborators",
    kind: "success",
    name: "removes a collaborator",
    path: `/api/github/repos/collaborators?${GADGET}&username=bob`,
    upstream: [github("DELETE", "/repos/acme/gadget/collaborators/bob", noContent)],
  },
  {
    handler: "DELETE /api/github/repos/collaborators",
    kind: "signed-out",
    name: "signed out",
    path: `/api/github/repos/collaborators?${GADGET}&username=bob`,
  },
  {
    handler: "DELETE /api/github/repos/collaborators",
    kind: "other-user",
    name: "a repo the user may not remove people from",
    as: "user-bob",
    path: `/api/github/repos/collaborators?${GADGET}&username=ada`,
    upstream: [
      github(
        "DELETE",
        "/repos/acme/gadget/collaborators/ada",
        refusal("Must have admin rights to Repository.", "collaborators/collaborators#remove-a-repository-collaborator"),
      ),
    ],
  },
  {
    handler: "DELETE /api/github/repos/collaborators",
    kind: "bad-input",
    name: "no username",
    path: `/api/github/repos/collaborators?${GADGET}`,
  },
];

const protectionCases: ContractCase[] = [
  {
    handler: "GET /api/github/repos/branch-protection",
    kind: "success",
    name: "a protected branch's rules",
    path: `/api/github/repos/branch-protection?${GADGET}&branch=trunk`,
    upstream: [github("GET", "/repos/acme/gadget/branches/trunk/protection", json(RULES))],
  },
  {
    handler: "GET /api/github/repos/branch-protection",
    kind: "success",
    name: "a branch that is not protected",
    path: `/api/github/repos/branch-protection?${GADGET}&branch=dev`,
    upstream: [github("GET", "/repos/acme/gadget/branches/dev/protection", json({ message: "Branch not protected" }, 404))],
  },
  {
    handler: "GET /api/github/repos/branch-protection",
    kind: "signed-out",
    name: "signed out",
    path: `/api/github/repos/branch-protection?${GADGET}&branch=trunk`,
  },
  {
    handler: "GET /api/github/repos/branch-protection",
    kind: "other-user",
    name: "a repo whose rules the user may not see",
    as: "user-bob",
    path: `/api/github/repos/branch-protection?${GADGET}&branch=trunk`,
    upstream: [
      github(
        "GET",
        "/repos/acme/gadget/branches/trunk/protection",
        refusal("Resource not accessible by integration", "branches/branch-protection#get-branch-protection"),
      ),
    ],
  },
  {
    handler: "GET /api/github/repos/branch-protection",
    kind: "bad-input",
    name: "no branch",
    path: `/api/github/repos/branch-protection?${GADGET}`,
  },

  {
    handler: "PUT /api/github/repos/branch-protection",
    kind: "success",
    name: "protects a branch with the rules given",
    path: "/api/github/repos/branch-protection",
    json: { owner: "acme", repo: "gadget", branch: "trunk", ...NEW_RULES },
    upstream: [github("PUT", "/repos/acme/gadget/branches/trunk/protection", json(RULES), NEW_RULES)],
  },
  {
    handler: "PUT /api/github/repos/branch-protection",
    kind: "signed-out",
    name: "signed out",
    path: "/api/github/repos/branch-protection",
    json: { owner: "acme", repo: "gadget", branch: "trunk", ...NEW_RULES },
  },
  {
    handler: "PUT /api/github/repos/branch-protection",
    kind: "other-user",
    name: "a repo whose rules the user may not change",
    as: "user-bob",
    path: "/api/github/repos/branch-protection",
    json: { owner: "acme", repo: "gadget", branch: "trunk", ...NEW_RULES },
    upstream: [
      github(
        "PUT",
        "/repos/acme/gadget/branches/trunk/protection",
        refusal("Upgrade to GitHub Pro or make this repository public to enable this feature.", "branches/branch-protection"),
        NEW_RULES,
      ),
    ],
  },
  {
    handler: "PUT /api/github/repos/branch-protection",
    kind: "bad-input",
    name: "no branch",
    path: "/api/github/repos/branch-protection",
    json: { owner: "acme", repo: "gadget", ...NEW_RULES },
  },
  {
    handler: "PUT /api/github/repos/branch-protection",
    kind: "bad-input",
    name: "rules that GitHub refuses",
    path: "/api/github/repos/branch-protection",
    json: { owner: "acme", repo: "gadget", branch: "trunk", enforce_admins: true },
    upstream: [
      github(
        "PUT",
        "/repos/acme/gadget/branches/trunk/protection",
        json({ message: "Invalid request.\n\n\"required_status_checks\" wasn't supplied." }, 422),
        { enforce_admins: true },
      ),
    ],
  },

  {
    handler: "DELETE /api/github/repos/branch-protection",
    kind: "success",
    name: "removes a branch's protection",
    path: `/api/github/repos/branch-protection?${GADGET}&branch=trunk`,
    upstream: [github("DELETE", "/repos/acme/gadget/branches/trunk/protection", noContent)],
  },
  {
    handler: "DELETE /api/github/repos/branch-protection",
    kind: "signed-out",
    name: "signed out",
    path: `/api/github/repos/branch-protection?${GADGET}&branch=trunk`,
  },
  {
    handler: "DELETE /api/github/repos/branch-protection",
    kind: "other-user",
    name: "a repo whose rules the user may not change",
    as: "user-bob",
    path: `/api/github/repos/branch-protection?${GADGET}&branch=trunk`,
    upstream: [
      github(
        "DELETE",
        "/repos/acme/gadget/branches/trunk/protection",
        refusal("Must have admin rights to Repository.", "branches/branch-protection#delete-branch-protection"),
      ),
    ],
  },
  {
    handler: "DELETE /api/github/repos/branch-protection",
    kind: "bad-input",
    name: "no branch",
    path: `/api/github/repos/branch-protection?${GADGET}`,
  },
];

const editingCases: ContractCase[] = [
  {
    handler: "POST /api/github/repos/branches",
    kind: "success",
    name: "creates a branch at a commit",
    path: "/api/github/repos/branches",
    json: { owner: "acme", repo: "gadget", branch: "fix/parser", sha: "c0ffee" },
    upstream: [
      github(
        "POST",
        "/repos/acme/gadget/git/refs",
        json({ ref: "refs/heads/fix/parser", node_id: "REF_1", object: { sha: "c0ffee", type: "commit" } }, 201),
        { ref: "refs/heads/fix/parser", sha: "c0ffee" },
      ),
    ],
  },
  {
    handler: "POST /api/github/repos/branches",
    kind: "signed-out",
    name: "signed out",
    path: "/api/github/repos/branches",
    json: { owner: "acme", repo: "gadget", branch: "fix", sha: "c0ffee" },
  },
  {
    handler: "POST /api/github/repos/branches",
    kind: "other-user",
    name: "a repo the user may not push to",
    as: "user-bob",
    path: "/api/github/repos/branches",
    json: { owner: "acme", repo: "gadget", branch: "fix", sha: "c0ffee" },
    upstream: [
      github(
        "POST",
        "/repos/acme/gadget/git/refs",
        refusal("Resource not accessible by integration", "git/refs#create-a-reference"),
        { ref: "refs/heads/fix", sha: "c0ffee" },
      ),
    ],
  },
  {
    handler: "POST /api/github/repos/branches",
    kind: "bad-input",
    name: "no sha",
    path: "/api/github/repos/branches",
    json: { owner: "acme", repo: "gadget", branch: "fix" },
  },
  {
    handler: "POST /api/github/repos/branches",
    kind: "bad-input",
    name: "a branch that already exists",
    path: "/api/github/repos/branches",
    json: { owner: "acme", repo: "gadget", branch: "trunk", sha: "c0ffee" },
    upstream: [
      github(
        "POST",
        "/repos/acme/gadget/git/refs",
        json({ message: "Reference already exists", documentation_url: `${DOCS}/git/refs#create-a-reference` }, 422),
        { ref: "refs/heads/trunk", sha: "c0ffee" },
      ),
    ],
  },

  {
    handler: "PUT /api/github/repos/contents",
    kind: "success",
    name: "saves a change to a file on a branch",
    path: "/api/github/repos/contents",
    json: {
      owner: "acme",
      repo: "gadget",
      path: FILE_PATH,
      content: base64("Hello"),
      message: "Update the docs",
      sha: "file-sha",
      branch: "feature/1",
    },
    upstream: [
      github("PUT", FILE_URL, json(SAVED_FILE), {
        message: "Update the docs",
        content: base64("Hello"),
        sha: "file-sha",
        branch: "feature/1",
      }),
    ],
  },
  {
    handler: "PUT /api/github/repos/contents",
    kind: "success",
    name: "creates a file on the default branch",
    path: "/api/github/repos/contents",
    json: { owner: "acme", repo: "gadget", path: "NOTES.md", content: base64("# Notes"), message: "Add notes" },
    upstream: [
      github(
        "PUT",
        "/repos/acme/gadget/contents/NOTES.md",
        json(
          {
            content: { name: "NOTES.md", path: "NOTES.md", sha: "notes-sha" },
            commit: { sha: "commit-sha", message: "Add notes" },
          },
          201,
        ),
        { message: "Add notes", content: base64("# Notes") },
      ),
    ],
  },
  {
    handler: "PUT /api/github/repos/contents",
    kind: "signed-out",
    name: "signed out",
    path: "/api/github/repos/contents",
    json: { owner: "acme", repo: "gadget", path: "NOTES.md", content: base64("# Notes"), message: "Add notes" },
  },
  {
    handler: "PUT /api/github/repos/contents",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: "/api/github/repos/contents",
    json: { owner: "acme", repo: "gadget", path: "NOTES.md", content: base64("# Notes"), message: "Add notes" },
    upstream: [
      github("PUT", "/repos/acme/gadget/contents/NOTES.md", hidden, { message: "Add notes", content: base64("# Notes") }),
    ],
  },
  {
    handler: "PUT /api/github/repos/contents",
    kind: "bad-input",
    name: "no message",
    path: "/api/github/repos/contents",
    json: { owner: "acme", repo: "gadget", path: "NOTES.md", content: base64("# Notes") },
  },
  {
    handler: "PUT /api/github/repos/contents",
    kind: "bad-input",
    name: "a file without the sha of its last version",
    path: "/api/github/repos/contents",
    json: { owner: "acme", repo: "gadget", path: "README.md", content: base64("# Gadget"), message: "Rewrite" },
    upstream: [
      github(
        "PUT",
        "/repos/acme/gadget/contents/README.md",
        json({ message: "Invalid request.\n\n\"sha\" wasn't supplied.", documentation_url: `${DOCS}/repos/contents` }, 422),
        { message: "Rewrite", content: base64("# Gadget") },
      ),
    ],
  },
  {
    handler: "PUT /api/github/repos/contents",
    kind: "bad-input",
    name: "a token that GitHub no longer accepts",
    path: "/api/github/repos/contents",
    json: { owner: "acme", repo: "gadget", path: "NOTES.md", content: base64("# Notes"), message: "Add notes" },
    upstream: [
      github("PUT", "/repos/acme/gadget/contents/NOTES.md", tokenRefused, { message: "Add notes", content: base64("# Notes") }),
    ],
  },

  {
    handler: "DELETE /api/github/repos/contents",
    kind: "success",
    name: "deletes a file on a branch",
    path: "/api/github/repos/contents",
    json: { owner: "acme", repo: "gadget", path: FILE_PATH, sha: "file-sha", message: "Remove the docs", branch: "feature/1" },
    upstream: [
      github(
        "DELETE",
        FILE_URL,
        json({ content: null, commit: { sha: "commit-sha", message: "Remove the docs", html_url: "https://github.com/acme/gadget/commit/commit-sha" } }),
        { message: "Remove the docs", sha: "file-sha", branch: "feature/1" },
      ),
    ],
  },
  {
    handler: "DELETE /api/github/repos/contents",
    kind: "signed-out",
    name: "signed out",
    path: "/api/github/repos/contents",
    json: { owner: "acme", repo: "gadget", path: "NOTES.md", sha: "notes-sha", message: "Remove notes" },
  },
  {
    handler: "DELETE /api/github/repos/contents",
    kind: "other-user",
    name: "a repo the user may not push to",
    as: "user-bob",
    path: "/api/github/repos/contents",
    json: { owner: "acme", repo: "gadget", path: "NOTES.md", sha: "notes-sha", message: "Remove notes" },
    upstream: [
      github("DELETE", "/repos/acme/gadget/contents/NOTES.md", refusal("Resource not accessible by integration", "repos/contents#delete-a-file"), {
        message: "Remove notes",
        sha: "notes-sha",
      }),
    ],
  },
  {
    handler: "DELETE /api/github/repos/contents",
    kind: "bad-input",
    name: "no sha",
    path: "/api/github/repos/contents",
    json: { owner: "acme", repo: "gadget", path: "NOTES.md", message: "Remove notes" },
  },
];

const FORKED = { id: 8, full_name: "ada/gadget", html_url: "https://github.com/ada/gadget", fork: true };

const forkAndStarCases: ContractCase[] = [
  {
    handler: "POST /api/github/fork",
    kind: "success",
    name: "forks a repo",
    path: "/api/github/fork",
    json: { fullName: "acme/gadget" },
    upstream: [github("POST", "/repos/acme/gadget/forks", json(FORKED, 202))],
  },
  { handler: "POST /api/github/fork", kind: "signed-out", name: "signed out", path: "/api/github/fork", json: { fullName: "acme/gadget" } },
  {
    handler: "POST /api/github/fork",
    kind: "other-user",
    name: "a repo the user may not fork",
    as: "user-bob",
    path: "/api/github/fork",
    json: { fullName: "acme/gadget" },
    upstream: [github("POST", "/repos/acme/gadget/forks", refusal("Resource not accessible by integration", "repos/forks#create-a-fork"))],
  },
  {
    handler: "POST /api/github/fork",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: "/api/github/fork",
    json: { fullName: "acme/gadget" },
    upstream: [github("POST", "/repos/acme/gadget/forks", hidden)],
  },
  { handler: "POST /api/github/fork", kind: "bad-input", name: "no fullName", path: "/api/github/fork", json: {} },
  {
    handler: "POST /api/github/fork",
    kind: "bad-input",
    name: "a fullName without a slash",
    path: "/api/github/fork",
    json: { fullName: "gadget" },
    upstream: [github("POST", "/repos/gadget/forks", hidden)],
  },
  {
    handler: "POST /api/github/fork",
    kind: "bad-input",
    name: "rate limited",
    path: "/api/github/fork",
    json: { fullName: "acme/gadget" },
    upstream: [github("POST", "/repos/acme/gadget/forks", rateLimited)],
  },
  {
    handler: "POST /api/github/fork",
    kind: "bad-input",
    name: "a token that GitHub no longer accepts",
    path: "/api/github/fork",
    json: { fullName: "acme/gadget" },
    upstream: [github("POST", "/repos/acme/gadget/forks", tokenRefused)],
  },

  {
    handler: "POST /api/github/sync-fork",
    kind: "success",
    name: "syncs the branch given",
    path: "/api/github/sync-fork",
    json: { owner: "ada", repo: "gadget", branch: "main" },
    upstream: [
      github(
        "POST",
        "/repos/ada/gadget/merge-upstream",
        json({ message: "Successfully fetched and fast-forwarded from upstream acme:trunk.", merge_type: "fast-forward", base_branch: "acme:trunk" }),
        { branch: "main" },
      ),
    ],
  },
  {
    handler: "POST /api/github/sync-fork",
    kind: "success",
    name: "syncs the default branch when none is given",
    path: "/api/github/sync-fork",
    json: { owner: "ada", repo: "gadget" },
    upstream: [
      github("GET", "/repos/ada/gadget", json({ ...FORKED, name: "gadget", default_branch: "main" })),
      github(
        "POST",
        "/repos/ada/gadget/merge-upstream",
        json({ message: "Successfully fetched and merged from upstream acme:trunk.", merge_type: "merge", base_branch: "acme:trunk" }),
        { branch: "main" },
      ),
    ],
  },
  {
    handler: "POST /api/github/sync-fork",
    kind: "signed-out",
    name: "signed out",
    path: "/api/github/sync-fork",
    json: { owner: "ada", repo: "gadget", branch: "main" },
  },
  {
    handler: "POST /api/github/sync-fork",
    kind: "other-user",
    name: "a fork the user may not push to",
    as: "user-bob",
    path: "/api/github/sync-fork",
    json: { owner: "ada", repo: "gadget", branch: "main" },
    upstream: [
      github("POST", "/repos/ada/gadget/merge-upstream", refusal("Resource not accessible by integration", "branches/branches#sync-a-fork-branch-with-the-upstream-repository"), {
        branch: "main",
      }),
    ],
  },
  { handler: "POST /api/github/sync-fork", kind: "bad-input", name: "no repo", path: "/api/github/sync-fork", json: { owner: "ada" } },
  {
    handler: "POST /api/github/sync-fork",
    kind: "bad-input",
    name: "a fork that can't be synced",
    path: "/api/github/sync-fork",
    json: { owner: "ada", repo: "gadget", branch: "main" },
    upstream: [github("POST", "/repos/ada/gadget/merge-upstream", json({ message: "This branch is not behind the upstream" }, 422), { branch: "main" })],
  },

  {
    handler: "POST /api/github/sync-fork",
    kind: "bad-input",
    name: "a fork whose changes conflict with its parent",
    path: "/api/github/sync-fork",
    json: { owner: "ada", repo: "gadget", branch: "main" },
    upstream: [github("POST", "/repos/ada/gadget/merge-upstream", json({ message: "There are merge conflicts" }, 409), { branch: "main" })],
  },

  {
    handler: "GET /api/github/star",
    kind: "success",
    name: "a repo the user starred",
    path: "/api/github/star?fullName=acme%2Fgadget",
    upstream: [github("GET", "/user/starred/acme/gadget", noContent)],
  },
  {
    handler: "GET /api/github/star",
    kind: "success",
    name: "a repo the user hasn't starred",
    path: "/api/github/star?fullName=acme%2Fgadget",
    upstream: [github("GET", "/user/starred/acme/gadget", hidden)],
  },
  { handler: "GET /api/github/star", kind: "signed-out", name: "signed out", path: "/api/github/star?fullName=acme%2Fgadget" },
  {
    handler: "GET /api/github/star",
    kind: "other-user",
    name: "ignores a parameter naming another user",
    path: "/api/github/star?fullName=acme%2Fgadget&userId=user-bob",
    upstream: [github("GET", "/user/starred/acme/gadget", hidden)],
  },
  { handler: "GET /api/github/star", kind: "bad-input", name: "no fullName", path: "/api/github/star" },
  {
    handler: "GET /api/github/star",
    kind: "bad-input",
    name: "a fullName without a slash",
    path: "/api/github/star?fullName=gadget",
    upstream: [github("GET", "/user/starred/gadget", hidden)],
  },

  {
    handler: "PUT /api/github/star",
    kind: "success",
    name: "stars a repo",
    path: "/api/github/star",
    json: { fullName: "acme/gadget" },
    upstream: [github("PUT", "/user/starred/acme/gadget", noContent)],
  },
  { handler: "PUT /api/github/star", kind: "signed-out", name: "signed out", path: "/api/github/star", json: { fullName: "acme/gadget" } },
  {
    handler: "PUT /api/github/star",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: "/api/github/star",
    json: { fullName: "acme/gadget" },
    upstream: [github("PUT", "/user/starred/acme/gadget", hidden)],
  },
  { handler: "PUT /api/github/star", kind: "bad-input", name: "no fullName", path: "/api/github/star", json: { fullName: "" } },
  {
    handler: "PUT /api/github/star",
    kind: "bad-input",
    name: "rate limited",
    path: "/api/github/star",
    json: { fullName: "acme/gadget" },
    upstream: [github("PUT", "/user/starred/acme/gadget", rateLimited)],
  },
  {
    handler: "PUT /api/github/star",
    kind: "bad-input",
    name: "a token that GitHub no longer accepts",
    path: "/api/github/star",
    json: { fullName: "acme/gadget" },
    upstream: [github("PUT", "/user/starred/acme/gadget", tokenRefused)],
  },

  {
    handler: "DELETE /api/github/star",
    kind: "success",
    name: "unstars a repo",
    path: "/api/github/star",
    json: { fullName: "acme/gadget" },
    upstream: [github("DELETE", "/user/starred/acme/gadget", noContent)],
  },
  { handler: "DELETE /api/github/star", kind: "signed-out", name: "signed out", path: "/api/github/star", json: { fullName: "acme/gadget" } },
  {
    handler: "DELETE /api/github/star",
    kind: "other-user",
    name: "a repo that GitHub hides from the user",
    as: "user-bob",
    path: "/api/github/star",
    json: { fullName: "acme/gadget" },
    upstream: [github("DELETE", "/user/starred/acme/gadget", hidden)],
  },
  { handler: "DELETE /api/github/star", kind: "bad-input", name: "no fullName", path: "/api/github/star", json: {} },
];

export const manageCases: ContractCase[] = [
  ...settingsCases,
  ...collaboratorCases,
  ...protectionCases,
  ...editingCases,
  ...forkAndStarCases,
];
