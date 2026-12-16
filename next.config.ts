import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // KYC uploads are up to 10 MB plus multipart overhead.
    serverActions: { bodySizeLimit: "11mb" },
    proxyClientMaxBodySize: "11mb",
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
