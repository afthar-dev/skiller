import { env } from "@/lib/env";

/**
 * For server actions: asks the API, as the caller, a question only the right member can get a 200 for. A server action is a public
 * endpoint, so it must prove who is asking before it does anything (here: expiring a cache tag). Returns the parsed body, or null when the
 * token is missing or refused, or the API cannot be reached. Runs on the server only; never sends cookies.
 */
export async function askAsCaller<T>(path: string, accessToken: unknown): Promise<T | null> {
  if (typeof accessToken !== "string" || accessToken.length === 0 || accessToken.length > 4096) return null;
  try {
    const res = await fetch(`${env.apiUrl}${path}`, {
      cache: "no-store",
      credentials: "omit",
      signal: AbortSignal.timeout(5_000),
      headers: { accept: "application/json", authorization: `Bearer ${accessToken}` },
    });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}
