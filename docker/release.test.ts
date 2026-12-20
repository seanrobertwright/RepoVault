import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, inject, it } from "vitest";
import { cleanUp, Installation } from "./harness";

// The release tests of the image: the candidate starts on an empty volume and on one that
// the previous release used, answers /healthz, and keeps the data and the master key.
//
// The previous release is REPOVAULT_PREVIOUS_IMAGE, which the release workflow sets to the
// last published image. Without it, as on a pull request or for the first release, the
// image under test makes the volume itself.

const DATA = "/app/data";
const FILES = ["dev.db", "dev.db-wal", "dev.db-shm"];
const folders: string[] = [];

afterEach(() => {
  cleanUp();
  for (const folder of folders.splice(0)) {
    try {
      rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // On Windows the database driver can hold a file a little after it is closed.
    }
  }
});

/** Runs scripts/release/release-data.mjs, and fails with what it printed unless it passed. */
function releaseData(command: "seed" | "check", database: string) {
  try {
    execFileSync(process.execPath, [resolve("scripts/release/release-data.mjs"), command, database], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    const { stderr } = error as { stderr?: string };
    throw new Error(`release-data ${command} failed:\n${stderr ?? error}`);
  }
}

/** Copies the database out of the volume, with its journal, into a new folder here. */
function copyOut(installation: Installation) {
  const folder = mkdtempSync(join(tmpdir(), "repovault-release-"));
  folders.push(folder);
  const listing = installation.asRoot(
    `cd ${DATA} && for file in ${FILES.join(" ")}; do [ -f "$file" ] && echo "$file $(base64 -w0 "$file")"; done; true`,
  );
  for (const line of listing.trim().split("\n").filter(Boolean)) {
    const [name, content] = line.split(" ");
    writeFileSync(join(folder, name), Buffer.from(content ?? "", "base64"));
  }
  return join(folder, "dev.db");
}

/** Puts a database back in the volume, as the app's user, without a journal. */
function copyIn(installation: Installation, database: string) {
  installation.asRoot(
    `cat > ${DATA}/dev.db && rm -f ${DATA}/dev.db-wal ${DATA}/dev.db-shm && chown 10001:10001 ${DATA}/dev.db`,
    readFileSync(database),
  );
}

/** A hash of the master key in the volume. The key itself never leaves it. */
const masterKey = (installation: Installation) => installation.asRoot(`sha256sum ${DATA}/master-key`).split(" ")[0];

/** Starts `image` on the volume, adds the release tests' data once it answers, and stops it. */
async function makeData(installation: Installation, image: string) {
  await installation.serve(async () => {}, image);
  const database = copyOut(installation);
  releaseData("seed", database);
  copyIn(installation, database);
  return masterKey(installation);
}

describe("the candidate image", () => {
  it("starts on an empty volume, and finds its data and master key at the next start", async () => {
    const image = inject("image");
    const installation = new Installation(image);
    const key = await makeData(installation, image);

    await installation.serve();
    releaseData("check", copyOut(installation));
    expect(masterKey(installation)).toBe(key);
  });

  it("starts on a volume from the previous release, and keeps its data and master key", async () => {
    const image = inject("image");
    const previous = process.env.REPOVAULT_PREVIOUS_IMAGE || image;
    const installation = new Installation(image);
    const key = await makeData(installation, previous);

    await installation.serve();
    releaseData("check", copyOut(installation));
    expect(masterKey(installation)).toBe(key);
  });
});
