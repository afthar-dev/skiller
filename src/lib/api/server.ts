import { env } from "@/lib/env";
import { readApiError } from "./errors";

const REVALIDATE_SECONDS = 60;
const TIMEOUT_MS = 5_000;

/**
 * For server components: public data only. Never sends cookies or a token, so what it fetches is the same for every visitor and is
 * safe to cache: by default for 60 seconds (so a profile hidden by a moderator can stay visible that long), or as `next` says.
 * Gives up after 5 seconds, so a hung API cannot hang the render. Returns null on 404; throws ApiError on any other failure.
 */
export async function publicFetch<T>(path: string, init?: RequestInit & { next?: { revalidate?: number | false; tags?: string[] } }): Promise<T | null> {
  const res = await fetch(`${env.apiUrl}${path}`, {
    next: { revalidate: REVALIDATE_SECONDS },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    ...init,
    credentials: "omit",
    headers: { accept: "application/json", ...(init?.headers as Record<string, string> | undefined) },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw await readApiError(res);
  return (await res.json()) as T;
}
