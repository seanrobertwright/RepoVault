import type { NextConfig } from "next";
import { securityHeaders } from "./src/shell/headers";
import { NOTICES_FILE } from "./src/shell/notices-file";

// Serves the API and the built UI (`npm run build`). It has no pages of its own.
const nextConfig: NextConfig = {
  output: "standalone",
  // By default `next dev` adds its own instructions for coding agents to AGENTS.md.
  // That file is tracked and ours to write.
  agentRules: false,
  experimental: { agentUpgrade: false },
  serverExternalPackages: [
    "@arizeai/openinference-instrumentation-anthropic",
    "@opentelemetry/sdk-node",
    "@langfuse/otel",
  ],
  // Copies the built UI into the standalone build, for src/app/[[...path]]/route.ts, and
  // public/, which Next.js serves itself. The key is a pattern, so its brackets are escaped.
  outputFileTracingIncludes: {
    "/\\[\\[...path\\]\\]": [
      "./dist/index.html",
      `./dist/${NOTICES_FILE}`,
      "./dist/assets/**/*",
      "./public/**/*",
    ],
  },
  headers: async () => [
    {
      source: "/(.*)",
      headers: Object.entries(securityHeaders()).map(([key, value]) => ({ key, value })),
    },
  ],
};

export default nextConfig;
