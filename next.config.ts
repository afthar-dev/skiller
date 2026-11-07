import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // Streamed shells can turn notFound() into a 200, so these stay off: real 404s matter.
  cacheComponents: false,
  partialPrefetching: false,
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
