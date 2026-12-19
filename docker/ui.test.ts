import { afterEach, expect, inject, it } from "vitest";
import { cleanUp, Installation } from "./harness";

afterEach(cleanUp);

// The contract suite covers how the server answers. This checks that the image has the files.
it("serves the built UI and its files from the image", async () => {
  await new Installation(inject("image")).serve(async (app) => {
    const page = await app.get("/ada/engine/graph");
    expect(page?.status).toBe(200);
    expect(page?.body).toContain('<div id="root"></div>');
    expect(page?.headers["cache-control"]).toBe("no-store");
    expect(page?.headers["content-security-policy"]).toMatch(/script-src 'self' 'sha256-[^;]+'(;|$)/);

    const files = [...page!.body.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map(([, path]) => path);
    expect(files).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^\/assets\/.+\.js$/),
        expect.stringMatching(/^\/assets\/.+\.css$/),
        "/RepoVault-Transparent.svg",
      ]),
    );
    for (const path of files) {
      const file = await app.get(path);
      expect(file?.status, path).toBe(200);
      expect(file?.headers["content-type"], path).not.toContain("text/html");
    }

    const notices = await app.get("/third-party-notices.txt");
    expect(notices?.headers["content-type"]).toContain("text/plain");
    expect(notices?.body).toContain("Rust crates in the programs");

    expect((await app.get("/api/unknown"))?.status).toBe(404);
  });
});
