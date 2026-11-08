import "server-only";
import { headers } from "next/headers";
import { isIP } from "node:net";
import { env, serverEnv } from "@/lib/env";
import { readApiError } from "./errors";

const REVALIDATE_SECONDS = 60;
const TIMEOUT_MS = 5_000;

export type PublicFetchOptions = {
  /** Seconds the response may be reused (default 60); 0 means every request; false means until a tag expires it. */
  revalidate?: number | false;
  tags?: string[];
  /** The visitor's address, so the API rate-limits the visitor and not this server. Only sent along with the server secret. */
  clientIp?: string;
};

/**
 * For server components: public data only. Never sends cookies or a token, so what it fetches is the same for every visitor and is
 * safe to cache: by default for 60 seconds (so a profile hidden by a moderator can stay visible that long), or as `revalidate` says.
 * Identifies this server to the API with SSR_SHARED_SECRET (X-Skiller-Server) and, when `clientIp` is given, names the visitor
 * (X-Skiller-Client-Ip). Gives up after 5 seconds, so a hung API cannot hang the render. Returns null on 404; throws ApiError otherwise.
 */
export async function publicFetch<T>(path: string, options: PublicFetchOptions = {}): Promise<T | null> {
  const secret = serverEnv.ssrSecret;
  const requestHeaders: Record<string, string> = { accept: "application/json" };
  if (secret) {
    requestHeaders["x-skiller-server"] = secret;
    if (options.clientIp) requestHeaders["x-skiller-client-ip"] = options.clientIp;
  }
  const res = await fetch(`${env.apiUrl}${path}`, {
    next: { revalidate: options.revalidate ?? REVALIDATE_SECONDS, ...(options.tags ? { tags: options.tags } : {}) },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    credentials: "omit",
    headers: requestHeaders,
  });
  if (res.status === 404) return null;
  if (!res.ok) throw await readApiError(res);
  return (await res.json()) as T;
}

/** The visitor's address: first entry of x-forwarded-for, if it is a valid address. Undefined outside a request or when absent. */
export async function visitorIp(): Promise<string | undefined> {
  try {
    const forwarded = (await headers()).get("x-forwarded-for");
    const first = forwarded?.split(",")[0]?.trim();
    return first && isIP(first) !== 0 ? first : undefined;
  } catch {
    return undefined;
  }
}
