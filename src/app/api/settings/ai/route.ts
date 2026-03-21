import { NextRequest, NextResponse } from "next/server";
import { auth, type SessionWithToken } from "@/lib/auth";
import { getAISettings, updateAISettings } from "@/lib/ai/ai-settings";
import { isEncryptionConfigured } from "@/lib/ai/encryption";

export async function GET() {
  const session = (await auth()) as SessionWithToken | null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const settings = await getAISettings();

  // Never send the actual API key to the client
  return NextResponse.json({
    provider: settings.provider,
    model: settings.model,
    endpointUrl: settings.endpointUrl,
    features: settings.features,
    isConfigured: settings.isConfigured,
    hasApiKey: settings.apiKey !== "",
    encryptionConfigured: isEncryptionConfigured(),
  });
}

export async function PUT(request: NextRequest) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    await updateAISettings(body);
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to update" },
      { status: 400 }
    );
  }
}
