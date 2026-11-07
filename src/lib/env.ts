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
