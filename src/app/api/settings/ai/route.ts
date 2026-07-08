import { NextRequest, NextResponse } from "next/server";
import { auth, type SessionWithToken } from "@/lib/auth";
import { getAISettings, updateAISettings } from "@/lib/ai/ai-settings";
import { isEncryptionConfigured } from "@/lib/ai/encryption";
import { filterProvidersForMode } from "@/lib/ai/provider-registry";

// Invalid-endpoint message (UI-SPEC copywriting contract).
const INVALID_ENDPOINT_MESSAGE =
  "Enter a valid URL. Remote deployments must use `https://`; local endpoints must use `http://localhost` or `127.0.0.1`.";

/**
 * SSRF guard for the user-supplied endpoint field. Accepts `https:` URLs, or
 * `http:` URLs whose host is localhost / 127.0.0.1 (loopback). Everything else
 * — including other schemes and non-loopback http hosts — is rejected.
 */
function isValidEndpointUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol === "https:") return true;
    if (url.protocol === "http:") {
      return url.hostname === "localhost" || url.hostname === "127.0.0.1";
    }
    return false;
  } catch {
    return false;
  }
}

export async function GET() {
  const session = (await auth()) as SessionWithToken | null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const settings = await getAISettings();

  // D-04: read the deployment mode server-side only. The raw mode string never
  // leaves the server — only the already-filtered provider list is returned.
  const mode = process.env.DEPLOYMENT_MODE === "remote" ? "remote" : "local";

  // Never send the actual API key to the client
  return NextResponse.json({
    provider: settings.provider,
    model: settings.model,
    endpointUrl: settings.endpointUrl,
    features: settings.features,
    isConfigured: settings.isConfigured,
    hasApiKey: settings.apiKey !== "",
    encryptionConfigured: isEncryptionConfigured(),
    availableProviders: filterProvidersForMode(mode),
  });
}

export async function PUT(request: NextRequest) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();

    // D-04: resolve the deployment mode server-side. The raw mode string never
    // leaves the server.
    const mode = process.env.DEPLOYMENT_MODE === "remote" ? "remote" : "local";

    // D-04 write-path gate (CR-01): reject any provider that is not available
    // in the active deployment mode BEFORE it is persisted. This is the real
    // security boundary — the GET-side filtered dropdown is only cosmetic, so
    // an authenticated client could otherwise PUT {"provider":"codex-cli"} in
    // remote mode and activate a host-credential CLI provider. Because the
    // filtered list only ever contains known registry descriptors, this check
    // also rejects arbitrary/unknown provider ids (WR-03 / IN-03).
    if (typeof body.provider === "string") {
      const allowed = filterProvidersForMode(mode).some(
        (p) => p.id === body.provider
      );
      if (!allowed) {
        return NextResponse.json(
          { error: "Provider is not available in this deployment mode" },
          { status: 400 }
        );
      }
    }

    // SSRF guard: validate the newly-exposed endpoint field before persist.
    if (typeof body.endpointUrl === "string" && body.endpointUrl !== "") {
      if (!isValidEndpointUrl(body.endpointUrl)) {
        return NextResponse.json(
          { error: INVALID_ENDPOINT_MESSAGE },
          { status: 400 }
        );
      }
    }

    await updateAISettings(body);
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to update" },
      { status: 400 }
    );
  }
}
