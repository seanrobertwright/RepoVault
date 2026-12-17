import { createClient } from "@libsql/client";
import { afterAll, expect, inject, it } from "vitest";
import { connect } from "./harness/database";
import { SEED } from "./harness/seed";
import { signIn } from "./harness/sign-in";

/** Requests sent together. Their answers depend on their order, so they have no golden files. */

const { servers, databaseUrl } = inject("contract");
// The route these send to is still in Next.js.
const baseUrl = servers.next;
const client = createClient({ url: databaseUrl });
const database = connect(client);

afterAll(() => client.close());

// Two requests alone often miss each other, so this sends many, each for its own finding. Next.js
// still rarely overlaps them, so the test of its route handler covers that. A backend with several
// threads does overlap them.
it("keeps simultaneous changes to different findings of a report", async () => {
  await database.reset(SEED);
  const findings = Array.from({ length: 30 }, (_, index) => ({
    testId: "secrets",
    testName: "secrets",
    severity: "high",
    message: `API key ${index}`,
  }));
  await client.execute({
    sql: "UPDATE SecurityReport SET findings = ? WHERE id = 'report-done'",
    args: [JSON.stringify(findings)],
  });
  const session = await signIn(client, "user-ada");

  const responses = await Promise.all(
    findings.map((_, index) =>
      fetch(`${baseUrl}/api/security/reports/report-done/findings/${index}`, {
        method: "PATCH",
        headers: { ...session, origin: baseUrl, "content-type": "application/json" },
        body: JSON.stringify({ status: "dismissed", reviewNote: `Note ${index}` }),
      }),
    ),
  );
  expect(new Set(responses.map(({ status }) => status))).toEqual(new Set([200]));

  const { rows } = await client.execute(
    "SELECT findings, reviewedScore, reviewedGrade FROM SecurityReport WHERE id = 'report-done'",
  );
  const saved = JSON.parse(String(rows[0].findings)) as Array<{ status?: string; reviewNote?: string }>;
  expect(saved.map(({ status, reviewNote }) => [status, reviewNote])).toEqual(
    findings.map((_, index) => ["dismissed", `Note ${index}`]),
  );
  // The score belongs to the same state as the findings.
  expect(rows[0]).toMatchObject({ reviewedScore: 100, reviewedGrade: "healthy" });
});
