import type { NextConfig } from "next";
import { securityHeaders } from "./src/shell/security-headers";

// TEMPORARY, until the Next.js pages are gone (#44). Next.js starts every page from
// inline scripts that differ each time, so the hash in the shared policy can't cover them.
const headers = securityHeaders({
  "script-src": [
    "'self'",
    "'unsafe-inline'",
    ...(process.env.NODE_ENV !== "production" ? ["'unsafe-eval'"] : []),
  ],
});

const nextConfig: NextConfig = {
  output: "standalone",
  // By default `next dev` adds its own instructions for coding agents to AGENTS.md.
  // That file is tracked and ours to write.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // Next.js dev-tools overlay ("N Issues" pill). This is a FRAMEWORK affordance
  // rendered only by `next dev` — it is NOT an application error surface and never
  // appears in the production/standalone build. Repositioned to bottom-right so it
  // no longer parks under the bottom-left nav (D-07).
  devIndicators: {
    position: "bottom-right",
  },
  serverExternalPackages: [
    "@arizeai/openinference-instrumentation-anthropic",
    "@opentelemetry/sdk-node",
    "@langfuse/otel",
  ],
  redirects: async () => [
    {
      source: "/terminal",
      destination: "/",
      permanent: true,
    },
  ],
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "avatars.githubusercontent.com",
      },
    ],
  },
  headers: async () => [
    {
      source: "/(.*)",
      headers: Object.entries(headers).map(([key, value]) => ({ key, value })),
    },
  ],
};

export default nextConfig;
