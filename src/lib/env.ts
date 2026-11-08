export type Env = { apiUrl: string; siteUrl: string };

function required(raw: Record<string, string | undefined>, name: string): string {
  const value = raw[name];
  if (!value) throw new Error(`Missing required environment variable ${name}`);
  return value.replace(/\/+$/, "");
}

export function parseEnv(raw: Record<string, string | undefined>): Env {
  return {
    apiUrl: required(raw, "NEXT_PUBLIC_API_URL"),
    siteUrl: required(raw, "NEXT_PUBLIC_SITE_URL"),
  };
}

// Literal property access is required so Next.js can inline NEXT_PUBLIC_* values.
export const env: Env = parseEnv({
  NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
});

/**
 * Server-only settings. A getter, so it is read when used; it is not NEXT_PUBLIC_, so Next never puts it in a browser bundle.
 * The secret that tells the API this request comes from the web server (see publicFetch).
 */
export const serverEnv = {
  get ssrSecret(): string | undefined {
    return process.env.SSR_SHARED_SECRET || undefined;
  },
};
