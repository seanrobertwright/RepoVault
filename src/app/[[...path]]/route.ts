import { readFile } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { NOTICES_FILE } from "@/shell/notices-file";

// Every address that no other route or file in public/ has: the built files of the UI,
// the page for the UI's own addresses, and a 404 below /api. The Rust server does the
// same in crates/server/src/ui.rs.

/** Where `vite build` puts the UI. The standalone build has a copy (see next.config.ts). */
const UI = resolve(/* turbopackIgnore: true */ process.cwd(), "dist");

/** The files that the build names after their content. */
const HASHED = join(UI, "assets") + sep;

const CONTENT_TYPES: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".wasm": "application/wasm",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

/** The file at this address, or null unless it is one that the build named. */
async function readHashedFile(pathname: string) {
  try {
    const path = join(UI, decodeURIComponent(pathname));
    // An encoded slash can hide a ".." that leads out of the folder.
    if (!path.startsWith(HASHED)) return null;
    const type = CONTENT_TYPES[extname(path)] ?? "application/octet-stream";
    return { type, content: new Uint8Array(await readFile(/* turbopackIgnore: true */ path)) };
  } catch {
    return null;
  }
}

const isApi = (pathname: string) => /^\/api(\/|$)/.test(pathname);

const notFound = () => Response.json({ error: "Not found" }, { status: 404 });

export async function GET(request: Request) {
  const { pathname } = new URL(request.url);
  if (isApi(pathname)) return notFound();

  const file = await readHashedFile(pathname);
  if (file) {
    return new Response(file.content, {
      headers: {
        "content-type": file.type,
        "cache-control": "public, max-age=31536000, immutable",
      },
    });
  }
  // Its name never changes, so browsers have to ask whether the content did.
  if (pathname === `/${NOTICES_FILE}`) {
    const notices = await readFile(/* turbopackIgnore: true */ join(UI, NOTICES_FILE));
    return new Response(new Uint8Array(notices), {
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-cache" },
    });
  }
  // Read each time, because `npm run build:shell` can replace it while the server runs.
  const page = await readFile(/* turbopackIgnore: true */ join(UI, "index.html"), "utf8");
  return new Response(page, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

/** The UI only answers GET. */
async function refuse(request: Request) {
  if (isApi(new URL(request.url).pathname)) return notFound();
  return new Response(null, { status: 405, headers: { allow: "GET, HEAD" } });
}

export { refuse as POST, refuse as PUT, refuse as PATCH, refuse as DELETE };
