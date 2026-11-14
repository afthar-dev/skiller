import { describe, expect, it } from "vitest";
import { findPublicSecrets, validateEnv } from "./env";

const ok = { NEXT_PUBLIC_API_URL: "https://api.example.com/", NEXT_PUBLIC_SITE_URL: "https://www.example.com" };
const production = {
  ...ok,
  VERCEL_ENV: "production",
  SSR_SHARED_SECRET: "x".repeat(32),
  CSP_MEDIA_ORIGINS: "https://media.example.com",
  CSP_STORAGE_ORIGINS: "https://store.example.com",
  GRIEVANCE_OFFICER_NAME: "A Person",
  GRIEVANCE_OFFICER_EMAIL: "grievance@example.com",
};

describe("validateEnv", () => {
  it("accepts the two required addresses alone outside production, and trims trailing slashes", () => {
    const env = validateEnv(ok);
    expect(env.apiUrl).toBe("https://api.example.com");
    expect(env.production).toBe(false);
    expect(env.sentryDsn).toBeUndefined();
  });

  it("names the missing variable", () => {
    expect(() => validateEnv({ NEXT_PUBLIC_SITE_URL: ok.NEXT_PUBLIC_SITE_URL })).toThrow(/Missing required environment variable NEXT_PUBLIC_API_URL/);
    expect(() => validateEnv({ ...ok, NEXT_PUBLIC_SITE_URL: "" })).toThrow(/NEXT_PUBLIC_SITE_URL/);
  });

  it("rejects an address that is not http(s)", () => {
    expect(() => validateEnv({ ...ok, NEXT_PUBLIC_API_URL: "ftp://x" })).toThrow(/NEXT_PUBLIC_API_URL/);
  });

  it("passes a complete production environment", () => {
    const env = validateEnv(production);
    expect(env.production).toBe(true);
    expect(env.mediaOrigins).toEqual(["https://media.example.com"]);
    expect(env.grievanceOfficer?.email).toBe("grievance@example.com");
  });

  it.each(["SSR_SHARED_SECRET", "CSP_MEDIA_ORIGINS", "CSP_STORAGE_ORIGINS", "GRIEVANCE_OFFICER_NAME", "GRIEVANCE_OFFICER_EMAIL"])("production without %s fails naming it", (name) => {
    expect(() => validateEnv({ ...production, [name]: undefined })).toThrow(new RegExp(name));
  });

  it("production needs https addresses and a long enough shared secret", () => {
    expect(() => validateEnv({ ...production, NEXT_PUBLIC_API_URL: "http://api.example.com" })).toThrow(/NEXT_PUBLIC_API_URL must be an https/);
    expect(() => validateEnv({ ...production, SSR_SHARED_SECRET: "short" })).toThrow(/SSR_SHARED_SECRET/);
  });

  it("CSP_MODE defaults to enforce in production and report-only elsewhere, and rejects other values", () => {
    expect(validateEnv({ ...ok, NODE_ENV: "production" }).cspMode).toBe("enforce");
    expect(validateEnv({ ...ok, NODE_ENV: "development" }).cspMode).toBe("report-only");
    expect(validateEnv({ ...ok, CSP_MODE: "report-only", NODE_ENV: "production" }).cspMode).toBe("report-only");
    expect(() => validateEnv({ ...ok, CSP_MODE: "off" })).toThrow(/CSP_MODE/);
  });

  it("a Sentry token needs the organization and project too, so the upload cannot fail quietly", () => {
    expect(() => validateEnv({ ...ok, SENTRY_AUTH_TOKEN: "t" })).toThrow(/SENTRY_ORG, SENTRY_PROJECT/);
    expect(() => validateEnv({ ...ok, SENTRY_AUTH_TOKEN: "t", SENTRY_ORG: "o" })).toThrow(/SENTRY_PROJECT/);
    expect(() => validateEnv({ ...ok, SENTRY_AUTH_TOKEN: "t", SENTRY_ORG: "o", SENTRY_PROJECT: "p" })).not.toThrow();
    expect(() => validateEnv({ ...ok, SENTRY_ORG: "o" })).not.toThrow();
  });

  it("SITEMAP_CACHE_SECONDS must be a whole number, and at least 300 in production", () => {
    expect(() => validateEnv({ ...ok, SITEMAP_CACHE_SECONDS: "0" })).not.toThrow();
    expect(() => validateEnv({ ...ok, SITEMAP_CACHE_SECONDS: "soon" })).toThrow(/SITEMAP_CACHE_SECONDS/);
    expect(() => validateEnv({ ...production, SITEMAP_CACHE_SECONDS: "0" })).toThrow(/SITEMAP_CACHE_SECONDS must be at least 300/);
    expect(() => validateEnv({ ...production, SITEMAP_CACHE_SECONDS: "600" })).not.toThrow();
  });

  it("rejects a media origin that is not an address", () => {
    expect(() => validateEnv({ ...ok, CSP_MEDIA_ORIGINS: "media.example.com" })).toThrow(/CSP_MEDIA_ORIGINS/);
  });

  it("fails when a secret-looking name has the NEXT_PUBLIC_ prefix", () => {
    expect(() => validateEnv({ ...ok, NEXT_PUBLIC_SSR_SHARED_SECRET: "x" })).toThrow(/NEXT_PUBLIC_SSR_SHARED_SECRET/);
    expect(() => validateEnv({ ...ok, NEXT_PUBLIC_SENTRY_AUTH_TOKEN: "x" })).toThrow(/NEXT_PUBLIC_SENTRY_AUTH_TOKEN/);
  });
});

describe("findPublicSecrets", () => {
  it("flags secret-looking public names but not the DSN, the Razorpay key id or ordinary settings", () => {
    expect(findPublicSecrets({ NEXT_PUBLIC_RAZORPAY_KEY_SECRET: "1", NEXT_PUBLIC_API_KEY: "1", NEXT_PUBLIC_CSP_MODE: "1" }).sort()).toEqual(["NEXT_PUBLIC_API_KEY", "NEXT_PUBLIC_CSP_MODE", "NEXT_PUBLIC_RAZORPAY_KEY_SECRET"]);
    expect(findPublicSecrets({ NEXT_PUBLIC_GRIEVANCE_OFFICER_EMAIL: "1" })).toEqual(["NEXT_PUBLIC_GRIEVANCE_OFFICER_EMAIL"]);
    expect(findPublicSecrets({ NEXT_PUBLIC_SENTRY_DSN: "1", NEXT_PUBLIC_RAZORPAY_KEY_ID: "1", NEXT_PUBLIC_SITE_URL: "1", NEXT_PUBLIC_E2E_HOOKS: "1", SSR_SHARED_SECRET: "1" })).toEqual([]);
  });
});
