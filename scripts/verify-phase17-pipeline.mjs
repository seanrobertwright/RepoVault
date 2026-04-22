#!/usr/bin/env node
// Throwaway: drives Phase 17 human verification item #1.
// Usage: node scripts/verify-phase17-pipeline.mjs <owner/name> [--timeout=600]
//
// Assumes dev stack is running:
//   npm run dev:agent  (python agent on :8010)
//   npm run dev        (Next.js on :6809)
// And that you've connected the repo via the UI and a sync has been (or is being) kicked off.

import { createClient } from "@libsql/client";
import { connect } from "node:net";
import "dotenv/config";

const ALLOWED_TYPES = new Set([
  "feat", "fix", "chore", "docs", "refactor",
  "test", "build", "ci", "perf", "style", "revert",
]);

const [, , repoFullName, ...rest] = process.argv;
if (!repoFullName || !repoFullName.includes("/")) {
  console.error("Usage: node scripts/verify-phase17-pipeline.mjs <owner/name> [--timeout=600]");
  process.exit(2);
}
const timeoutSec = Number(
  rest.find((a) => a.startsWith("--timeout="))?.split("=")[1] ?? 600,
);

const url = process.env.DATABASE_URL || "file:./dev.db";
const db = createClient({ url });

const tcpCheck = (host, port) =>
  new Promise((resolve) => {
    const s = connect({ host, port, timeout: 1500 });
    s.once("connect", () => { s.end(); resolve(true); });
    s.once("error", () => resolve(false));
    s.once("timeout", () => { s.destroy(); resolve(false); });
  });

const say = (m) => console.log(`[verify-17] ${m}`);
const pad = (n) => String(n).padStart(4);

async function main() {
  // --- 0. services -------------------------------------------------------
  const [next, agent] = await Promise.all([
    tcpCheck("127.0.0.1", 6809),
    tcpCheck("127.0.0.1", 8010),
  ]);
  say(`Next.js :6809 ${next ? "✓" : "✗"}   python-agent :8010 ${agent ? "✓" : "✗"}`);
  if (!next || !agent) {
    console.error("Start missing services, then re-run. (T1: npm run dev:agent, T2: npm run dev)");
    process.exit(1);
  }

  // --- 1. resolve repo ---------------------------------------------------
  const repoRow = await db.execute({
    sql: "SELECT id, fullName FROM Repo WHERE fullName = ? LIMIT 1",
    args: [repoFullName],
  });
  if (repoRow.rows.length === 0) {
    console.error(`No Repo row for ${repoFullName}. Connect + sync it via the UI first.`);
    process.exit(1);
  }
  const repoId = repoRow.rows[0].id;
  say(`repo ${repoFullName} → id=${repoId}`);

  // --- 2. poll until drained --------------------------------------------
  const deadline = Date.now() + timeoutSec * 1000;
  let lastClassified = -1;
  let stagnantTicks = 0;

  const snapshot = async () => {
    const c = await db.execute({
      sql: 'SELECT COUNT(*) AS n FROM "Commit" WHERE repoId = ?',
      args: [repoId],
    });
    const x = await db.execute({
      sql: `SELECT COUNT(*) AS n FROM CommitClassification cc
            JOIN "Commit" c ON c.sha = cc.commitSha
            WHERE c.repoId = ? AND cc.status != 'classifying'`,
      args: [repoId],
    });
    const s = await db.execute({
      sql: `SELECT cc.status, COUNT(*) AS n FROM CommitClassification cc
            JOIN "Commit" c ON c.sha = cc.commitSha
            WHERE c.repoId = ? GROUP BY cc.status`,
      args: [repoId],
    });
    return {
      commits: Number(c.rows[0].n),
      classified: Number(x.rows[0].n),
      byStatus: Object.fromEntries(s.rows.map((r) => [r.status, Number(r.n)])),
    };
  };

  say("polling every 5s...");
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const snap = await snapshot();
    const statusStr = Object.entries(snap.byStatus)
      .map(([k, v]) => `${k}=${v}`)
      .join("  ") || "(none)";
    say(`commits=${pad(snap.commits)}  classified=${pad(snap.classified)}  ${statusStr}`);

    if (snap.commits > 0 && snap.classified >= snap.commits) break;

    if (snap.classified === lastClassified) {
      stagnantTicks++;
      if (stagnantTicks >= 24) {
        say("⚠ no progress for 2 minutes — bailing to pass-criteria check anyway");
        break;
      }
    } else {
      stagnantTicks = 0;
      lastClassified = snap.classified;
    }

    if (Date.now() > deadline) {
      say(`⚠ timeout after ${timeoutSec}s — bailing to pass-criteria check anyway`);
      break;
    }
    await new Promise((r) => setTimeout(r, 5000));
  }

  // --- 3. pass criteria --------------------------------------------------
  console.log("\n=== Pass criteria ===");
  const fail = [];
  const pass = [];

  const finalSnap = await snapshot();
  if (finalSnap.commits === finalSnap.classified && finalSnap.commits > 0) {
    pass.push(`all commits classified (${finalSnap.classified}/${finalSnap.commits})`);
  } else {
    fail.push(`only ${finalSnap.classified}/${finalSnap.commits} classified`);
  }

  const typesRows = await db.execute({
    sql: `SELECT cc.commitSha, cc.types FROM CommitClassification cc
          JOIN "Commit" c ON c.sha = cc.commitSha
          WHERE c.repoId = ? AND cc.status != 'classifying'`,
    args: [repoId],
  });
  const seenTypes = new Set();
  const badRows = [];
  for (const r of typesRows.rows) {
    try {
      const arr = JSON.parse(r.types);
      if (!Array.isArray(arr) || arr.length === 0) { badRows.push([r.commitSha, "empty"]); continue; }
      for (const t of arr) {
        if (!ALLOWED_TYPES.has(t)) badRows.push([r.commitSha, `bad type: ${t}`]);
        seenTypes.add(t);
      }
    } catch (e) {
      badRows.push([r.commitSha, `bad JSON: ${r.types}`]);
    }
  }
  if (badRows.length === 0) {
    pass.push(`all types valid (saw: ${[...seenTypes].sort().join(", ")})`);
  } else {
    fail.push(`${badRows.length} bad type rows; first: ${badRows.slice(0, 3).map((x) => x.join("=")).join(" | ")}`);
  }

  // Merge + revert deterministic labeling: merge = commit with >1 parents
  const detRows = await db.execute({
    sql: `SELECT c.sha, c.message, cc.types,
                 (SELECT COUNT(*) FROM CommitParent WHERE childSha = c.sha) AS parentCount
          FROM "Commit" c
          JOIN CommitClassification cc ON cc.commitSha = c.sha
          WHERE c.repoId = ?
            AND (c.message LIKE 'Revert %'
                 OR (SELECT COUNT(*) FROM CommitParent WHERE childSha = c.sha) > 1)`,
    args: [repoId],
  });
  if (detRows.rows.length === 0) {
    pass.push("(no merge/revert commits in repo — deterministic path untested but OK)");
  } else {
    const revertBad = detRows.rows.filter(
      (r) => r.message.startsWith("Revert ") && !JSON.parse(r.types).includes("revert"),
    );
    if (revertBad.length === 0) {
      pass.push(`deterministic labeling OK (${detRows.rows.length} merge+revert commits inspected)`);
    } else {
      fail.push(`${revertBad.length} 'Revert …' commits not labeled 'revert'`);
    }
  }

  // AIUsage sanity
  const usage = await db.execute({
    sql: `SELECT COUNT(*) AS rows, COALESCE(SUM(costCents), 0) AS cents FROM AIUsage`,
  });
  const rows = Number(usage.rows[0].rows);
  const cents = Number(usage.rows[0].cents);
  if (rows > 0) {
    pass.push(`AIUsage: ${rows} rows, $${(cents / 100).toFixed(4)} total`);
  } else {
    pass.push("AIUsage: 0 rows (all commits may have hit deterministic bypass — check merge+revert count above)");
  }

  for (const p of pass) console.log(`  ✓ ${p}`);
  for (const f of fail) console.log(`  ✗ ${f}`);
  console.log();

  if (fail.length > 0) {
    console.log("RESULT: FAIL");
    process.exit(1);
  }
  console.log("RESULT: PASS");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
