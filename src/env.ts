import { z } from "zod";
import { toOrigins, type CspMode } from "./lib/security/csp";

/**
 * Every environment variable the web app reads, checked once at build and again at start (next.config.ts calls validateEnv).
 * Missing values fail with the variable's name. Values only the real production deployment needs are required when
 * VERCEL_ENV=production, so previews, CI and the e2e stack build without them.
 */

const url = z.url({ protocol: /^https?$/ });
const list = z
  .string()
  .optional()
  .transform((v) => (v ?? "").split(",").map((s) => s.trim()).filter(Boolean));

const schema = z.object({
  NEXT_PUBLIC_API_URL: url,
  NEXT_PUBLIC_SITE_URL: url,
  NEXT_PUBLIC_SENTRY_DSN: z.string().optional(),
  NEXT_PUBLIC_E2E_HOOKS: z.string().optional(),
  SSR_SHARED_SECRET: z.string().min(32, "must be at least 32 characters").optional(),
  CSP_MODE: z.enum(["enforce", "report-only"]).optional(),
  CSP_MEDIA_ORIGINS: list,
  CSP_STORAGE_ORIGINS: list,
  SENTRY_AUTH_TOKEN: z.string().optional(),
  GRIEVANCE_OFFICER_NAME: z.string().optional(),
  GRIEVANCE_OFFICER_EMAIL: z.string().optional(),
  VERCEL_ENV: z.string().optional(),
});

/** Names that carry a secret: they must never be NEXT_PUBLIC_, because Next puts those in the browser bundle. */
const SECRET_WORDS = /SECRET|TOKEN|PASSWORD|PRIVATE|KEY|DATABASE_URL/;
/** Server-only variables of this app. */
const SERVER_ONLY = ["SSR_SHARED_SECRET", "SENTRY_AUTH_TOKEN", "CSP_MEDIA_ORIGINS", "CSP_STORAGE_ORIGINS", "CSP_MODE"];
/** The one key that is meant for the browser: the Razorpay key id (a public identifier, not the secret). */
const PUBLIC_KEY_ID = /_KEY_ID$/;

export function findPublicSecrets(raw: Record<string, string | undefined>): string[] {
  return Object.keys(raw).filter((name) => {
    if (!name.startsWith("NEXT_PUBLIC_")) return false;
    const rest = name.slice("NEXT_PUBLIC_".length);
    if (SERVER_ONLY.includes(rest)) return true;
    return SECRET_WORDS.test(PUBLIC_KEY_ID.test(rest) ? rest.replace(PUBLIC_KEY_ID, "") : rest);
  });
}

export type ValidatedEnv = {
  apiUrl: string;
  siteUrl: string;
  sentryDsn: string | undefined;
  ssrSecret: string | undefined;
  cspMode: CspMode;
  mediaOrigins: string[];
  storageOrigins: string[];
  grievanceOfficer: { name: string; email: string } | undefined;
  production: boolean;
};

export function validateEnv(raw: Record<string, string | undefined>): ValidatedEnv {
  const leaked = findPublicSecrets(raw);
  if (leaked.length) throw new Error(`Environment variable ${leaked.join(", ")} looks like a secret but starts with NEXT_PUBLIC_, which ships it to every browser. Rename it without the prefix.`);

  const result = schema.safeParse(Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v === "" ? undefined : v])));
  if (!result.success) {
    const problems = result.error.issues.map((i) => {
      const name = String(i.path[0] ?? "env");
      return raw[name] ? `${name}: ${i.message}` : `Missing required environment variable ${name}`;
    });
    throw new Error(`Invalid environment. ${problems.join("; ")}`);
  }
  const v = result.data;
  const production = v.VERCEL_ENV === "production";

  if (production) {
    const missing: string[] = [];
    if (!v.SSR_SHARED_SECRET) missing.push("SSR_SHARED_SECRET");
    if (v.CSP_MEDIA_ORIGINS.length === 0) missing.push("CSP_MEDIA_ORIGINS");
    if (v.CSP_STORAGE_ORIGINS.length === 0) missing.push("CSP_STORAGE_ORIGINS");
    if (!v.GRIEVANCE_OFFICER_NAME) missing.push("GRIEVANCE_OFFICER_NAME");
    if (!v.GRIEVANCE_OFFICER_EMAIL) missing.push("GRIEVANCE_OFFICER_EMAIL");
    if (missing.length) throw new Error(`Missing required environment variable ${missing.join(", ")} (required when VERCEL_ENV=production)`);
    for (const name of ["NEXT_PUBLIC_API_URL", "NEXT_PUBLIC_SITE_URL"] as const) {
      if (!v[name].startsWith("https://")) throw new Error(`${name} must be an https:// address in production`);
    }
  }

  const bad = [...v.CSP_MEDIA_ORIGINS, ...v.CSP_STORAGE_ORIGINS].filter((o) => toOrigins([o]).length === 0);
  if (bad.length) throw new Error(`CSP_MEDIA_ORIGINS and CSP_STORAGE_ORIGINS take http(s) addresses; not valid: ${bad.join(", ")}`);

  return {
    apiUrl: v.NEXT_PUBLIC_API_URL.replace(/\/+$/, ""),
    siteUrl: v.NEXT_PUBLIC_SITE_URL.replace(/\/+$/, ""),
    sentryDsn: v.NEXT_PUBLIC_SENTRY_DSN,
    ssrSecret: v.SSR_SHARED_SECRET,
    cspMode: v.CSP_MODE ?? (raw.NODE_ENV === "production" ? "enforce" : "report-only"),
    mediaOrigins: toOrigins(v.CSP_MEDIA_ORIGINS),
    storageOrigins: toOrigins(v.CSP_STORAGE_ORIGINS),
    grievanceOfficer: v.GRIEVANCE_OFFICER_NAME && v.GRIEVANCE_OFFICER_EMAIL ? { name: v.GRIEVANCE_OFFICER_NAME, email: v.GRIEVANCE_OFFICER_EMAIL } : undefined,
    production,
  };
}
