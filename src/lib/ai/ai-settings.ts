import { prisma } from "@/lib/prisma";
import { decrypt, isEncryptionConfigured } from "./encryption";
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

  // WR-05: parse the features column defensively. An empty/null/corrupted value
  // (manual edit, failed migration, partial write) would otherwise throw out of
  // an un-try/catch'd GET handler and 500 the entire settings endpoint. Degrade
  // to empty features instead.
  let features: Record<string, boolean> = {};
  try {
    features = settings.features ? JSON.parse(settings.features) : {};
  } catch {
    features = {};
  }

  return {
    provider: settings.provider as AIProviderConfig["provider"],
    apiKey: decryptedKey,
    model: settings.model,
    endpointUrl: settings.endpointUrl,
    features,
    isConfigured:
      settings.provider !== "none" &&
      (descriptor?.isCliProvider === true ||
        descriptor?.requiresApiKey === false ||
        decryptedKey !== ""),
  };
}
