import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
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
};

export default nextConfig;
