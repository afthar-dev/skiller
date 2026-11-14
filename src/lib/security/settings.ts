import { toOrigins, type CspMode } from "./csp";

/**
 * What the proxy needs to build the policy for a request. Plain reads (the values were checked by validateEnv at build and start).
 * Literal property access, so Next can inline the NEXT_PUBLIC_ ones.
 */
export function cspSettings() {
  const production = process.env.NODE_ENV === "production";
  const mode: CspMode = (process.env.CSP_MODE as CspMode | undefined) || (production ? "enforce" : "report-only");
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "";
  return {
    mode,
    apiOrigin: process.env.NEXT_PUBLIC_API_URL ?? "",
    mediaOrigins: toOrigins((process.env.CSP_MEDIA_ORIGINS ?? "").split(",")),
    storageOrigins: toOrigins((process.env.CSP_STORAGE_ORIGINS ?? "").split(",")),
    sentryDsn: process.env.NEXT_PUBLIC_SENTRY_DSN || undefined,
    development: process.env.NODE_ENV === "development",
    upgradeInsecure: production && siteUrl.startsWith("https://"),
  };
}
