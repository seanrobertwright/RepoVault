import type { NextConfig } from "next";

// Pragmatic single-user CSP (NOT nonce-based):
// - script-src 'unsafe-inline' is required by the inline theme script in src/app/layout.tsx
// - img-src allows GitHub avatars and arbitrary https image hosts in sanitized README markdown
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'" + (process.env.NODE_ENV !== "production" ? " 'unsafe-eval'" : ""),
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",
  "font-src 'self'",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
].join("; ");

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
      headers: [
        { key: "Content-Security-Policy", value: csp },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "X-Frame-Options", value: "DENY" },
      ],
    },
  ],
};

export default nextConfig;
