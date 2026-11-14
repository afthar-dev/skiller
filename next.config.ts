import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";
import { validateEnv } from "./src/env";
import { legacyRedirects } from "./src/lib/redirects";
import { nonProductionAssetRules, securityHeaders } from "./src/lib/security/headers";
import { isProductionDeployment } from "./src/lib/seo/is-indexable-host";

// Fails the build (and the start) naming the variable that is missing or wrong.
validateEnv(process.env);

const nextConfig: NextConfig = {
  // e2e builds go to their own folder so they never overwrite a normal build.
  // Always defined, so ordinary builds fold the test hook away entirely.
  env: { NEXT_PUBLIC_E2E_HOOKS: process.env.NEXT_PUBLIC_E2E_HOOKS ?? "" },
  distDir: process.env.E2E_DIST_DIR || ".next",
  poweredByHeader: false,
  // The legal pages read their Markdown at request time.
  outputFileTracingIncludes: {
    "/legal/[doc]": ["./content/legal/**/*"],
    // The sitemap lists the legal pages whose copy is final, so it reads the same files.
    "/sitemap/[id]": ["./content/legal/**/*"],
  },
  /* config options here */
  // Streamed shells can turn notFound() into a 200, so these stay off: real 404s matter.
  cacheComponents: false,
  partialPrefetching: false,
  async redirects() {
    return [...legacyRedirects];
  },
  async headers() {
    const production = isProductionDeployment();
    return [{ source: "/:path*", headers: securityHeaders(production) }, ...nonProductionAssetRules(production)];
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

// Source maps go to Sentry only when the owner has set SENTRY_AUTH_TOKEN (plus SENTRY_ORG and SENTRY_PROJECT). Without it the plain config is
// used: the build does not need the token, does not talk to Sentry and reports no telemetry. validateEnv requires all three variables together,
// and the upload's own failure stops the build (no errorHandler). Logs are quiet only on a developer's machine: CI and production show them.
export default process.env.SENTRY_AUTH_TOKEN
  ? withSentryConfig(nextConfig, { silent: !process.env.CI && process.env.VERCEL_ENV !== "production", telemetry: false, widenClientFileUpload: true, sourcemaps: { deleteSourcemapsAfterUpload: true } })
  : nextConfig;
