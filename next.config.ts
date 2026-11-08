import type { NextConfig } from "next";
import { legacyRedirects } from "./src/lib/redirects";

const nextConfig: NextConfig = {
  // e2e builds go to their own folder so they never overwrite a normal build.
  // Always defined, so ordinary builds fold the test hook away entirely.
  env: { NEXT_PUBLIC_E2E_HOOKS: process.env.NEXT_PUBLIC_E2E_HOOKS ?? "" },
  distDir: process.env.E2E_DIST_DIR || ".next",
  /* config options here */
  // Streamed shells can turn notFound() into a 200, so these stay off: real 404s matter.
  cacheComponents: false,
  partialPrefetching: false,
  async redirects() {
    return [...legacyRedirects];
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
