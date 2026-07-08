import { prisma } from "@/lib/prisma";
import { encrypt, decrypt, isEncryptionConfigured } from "./encryption";
import { getProviderDescriptor } from "./provider-registry";
import type { AIProviderConfig } from "./types";

export interface AISettingsConfig extends AIProviderConfig {
  features: Record<string, boolean>;
  isConfigured: boolean;
}

export async function getAISettings(): Promise<AISettingsConfig> {
  const settings = await prisma.aISettings.findFirst({ where: { id: 1 } });

  if (!settings) {
    return {
      provider: "none",
      apiKey: "",
      model: "",
      endpointUrl: "",
      features: {},
      isConfigured: false,
    };
  }

  let decryptedKey = "";
  if (settings.apiKey && isEncryptionConfigured()) {
    try {
      decryptedKey = decrypt(settings.apiKey);
    } catch {
      decryptedKey = "";
    }
  }

  // Configured-state derives from the single registry descriptor (D-05), not a
  // hardcoded id list: CLI providers and keyless providers (requiresApiKey ===
  // false, e.g. Local AI) are configured without a key; key providers need one.
  const descriptor = getProviderDescriptor(settings.provider);

  return {
    provider: settings.provider as AIProviderConfig["provider"],
    apiKey: decryptedKey,
    model: settings.model,
    endpointUrl: settings.endpointUrl,
    features: JSON.parse(settings.features),
    isConfigured:
      settings.provider !== "none" &&
      (descriptor?.isCliProvider === true ||
        descriptor?.requiresApiKey === false ||
        decryptedKey !== ""),
  };
}

export async function updateAISettings(
  data: Partial<{
    provider: string;
    apiKey: string;
    model: string;
    endpointUrl: string;
    features: Record<string, boolean>;
  }>
): Promise<void> {
  const updateData: Record<string, unknown> = {};

  if (data.provider !== undefined) updateData.provider = data.provider;
  if (data.model !== undefined) updateData.model = data.model;
  if (data.endpointUrl !== undefined) updateData.endpointUrl = data.endpointUrl;
  if (data.features !== undefined)
    updateData.features = JSON.stringify(data.features);

  if (data.apiKey !== undefined) {
    if (!isEncryptionConfigured()) {
      throw new Error("AI_ENCRYPTION_KEY must be set to save API keys");
    }
    updateData.apiKey = encrypt(data.apiKey);
  }

  await prisma.aISettings.upsert({
    where: { id: 1 },
    create: { id: 1, ...updateData } as Record<string, unknown>,
    update: updateData,
  });
}
