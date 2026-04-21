// Generates deterministic GitHub REST fixture JSON for Phase 16 Plan 02 tests.
// Run once: `node scripts/gen-phase16-fixtures.mjs`
// Committed output lands under src/__tests__/fixtures/github/.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const OUT = join(process.cwd(), "src", "__tests__", "fixtures", "github");
mkdirSync(OUT, { recursive: true });

const BASE_DATE = Date.UTC(2026, 3, 1, 0, 0, 0); // 2026-04-01T00:00:00Z
const HOUR_MS = 3600_000;

const sha = (n) => {
  const hex = n.toString(16).padStart(4, "0");
  // 40-char SHA-like string: "aaaa" repeated prefix + hex suffix
  return ("aaaa".repeat(9) + hex).slice(0, 40);
};

function commit(n, parents) {
  const date = new Date(BASE_DATE + n * HOUR_MS).toISOString();
  return {
    sha: sha(n),
    commit: {
      author: { name: "Alice", email: "alice@example.com", date },
      committer: { name: "Alice", email: "alice@example.com", date },
      message: `commit ${n}\n\nBody line for commit number ${n}.`,
    },
    author: { login: "alice" },
    committer: { login: "alice" },
    parents: parents.map((p) => ({ sha: sha(p) })),
  };
}

// Page 1 — commits 1..100, each parent = previous (commit 1 has no parents to mimic root? keep a parent for realism)
const page1 = [];
for (let n = 1; n <= 100; n++) {
  page1.push(commit(n, n === 1 ? [] : [n - 1]));
}
// Page 2 — commits 101..200
const page2 = [];
for (let n = 101; n <= 200; n++) {
  page2.push(commit(n, [n - 1]));
}
// Page 3 — commits 201..280 (80 commits, partial page — last page, hasMore=false)
const page3 = [];
for (let n = 201; n <= 280; n++) {
  page3.push(commit(n, [n - 1]));
}

writeFileSync(join(OUT, "commits-page-1.json"), JSON.stringify(page1, null, 2));
writeFileSync(join(OUT, "commits-page-2.json"), JSON.stringify(page2, null, 2));
writeFileSync(join(OUT, "commits-page-3.json"), JSON.stringify(page3, null, 2));

const branches = [
  { name: "main", commit: { sha: sha(200) }, protected: true },
  { name: "feature/x", commit: { sha: sha(150) }, protected: false },
];
writeFileSync(join(OUT, "branches.json"), JSON.stringify(branches, null, 2));

const tags = [{ name: "v1.0.0", commit: { sha: sha(100) } }];
writeFileSync(join(OUT, "tags.json"), JSON.stringify(tags, null, 2));

const repo = {
  default_branch: "main",
  pushed_at: "2026-04-18T12:00:00Z",
  owner: { login: "o" },
  name: "n",
};
writeFileSync(join(OUT, "repo.json"), JSON.stringify(repo, null, 2));

console.log("Phase 16 GitHub fixtures written to", OUT);
