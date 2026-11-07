import { env } from "@/lib/env";
import { readApiError } from "./errors";

/**
 * For server components: public data only. Never sends cookies or a token.
 * Returns null on 404; throws ApiError on any other failure.
 */
export async function publicFetch<T>(path: string, init?: RequestInit): Promise<T | null> {
  const res = await fetch(`${env.apiUrl}${path}`, {
    ...init,
    credentials: "omit",
    headers: { accept: "application/json", ...(init?.headers as Record<string, string> | undefined) },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw await readApiError(res);
  return (await res.json()) as T;
}
