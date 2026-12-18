import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // KYC uploads are up to 10 MB plus multipart overhead.
    serverActions: { bodySizeLimit: "11mb" },
    proxyClientMaxBodySize: "11mb",
    // Hostinger's build sandbox blocks the loopback connection child processes need.
    turbopackPluginRuntimeStrategy: "workerThreads",
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
