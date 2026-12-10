import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { logger } from "@/lib/logger";

/** The 400 answer that names which of these query parameters are absent or empty, if any are. */
export function refuseMissing(params: URLSearchParams, names: string[]): NextResponse | null {
  const missing = names.filter((name) => !params.get(name));
  if (missing.length === 0) return null;
  return NextResponse.json({ error: `Missing ${missing.join(", ")}` }, { status: 400 });
}

/**
 * Answers a `GET /api/pages/...` request with what `load` returns for the signed-in
 * user. When that is null, the item is missing or belongs to someone else, and the
 * two get the same answer. `load` can throw a `Response` to answer with that instead.
 */
export async function pageResponse<T extends object>(
  route: string,
  load: (userId: string) => Promise<T | null>,
): Promise<Response> {
  try {
    const session = await requireAuth();
    const page = await load(session.user.id);
    if (!page) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(page);
  } catch (error) {
    if (error instanceof Response) return error;
    logger.error("route_error", {
      route: `GET ${route}`,
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack?.split("\n").slice(0, 5).join("\n") : undefined,
    });
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
