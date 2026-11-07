import { env } from "@/lib/env";
import { readApiError } from "./errors";
import { setAccessToken } from "./token";

const RACE_DELAY_MS = 300;
const RACE_MAX_RETRIES = 2;

const lostListeners = new Set<() => void>();
let inFlight: Promise<string | null> | null = null;

/** Called once per failed refresh (401). Returns an unsubscribe function. */
export function onSessionLost(cb: () => void): () => void {
  lostListeners.add(cb);
  return () => lostListeners.delete(cb);
}

export function resetRefreshForTests(): void {
  inFlight = null;
  lostListeners.clear();
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function doRefresh(): Promise<string | null> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${env.apiUrl}/v1/auth/refresh`, {
      method: "POST",
      credentials: "include",
      headers: { accept: "application/json" },
    });
    if (res.ok) {
      const body = (await res.json()) as { accessToken: string };
      setAccessToken(body.accessToken);
      return body.accessToken;
    }
    const error = await readApiError(res);
    if (error.code === "REFRESH_RACE" && attempt < RACE_MAX_RETRIES) {
      await sleep(RACE_DELAY_MS);
      continue;
    }
    if (res.status === 401) {
      setAccessToken(null);
      lostListeners.forEach((cb) => cb());
      return null;
    }
    // Race exhausted or server trouble: the session may still be fine, so do not sign out.
    throw error;
  }
}

/** Single-flight refresh. Resolves to the new access token, or null when the session is gone. */
export function refreshSession(): Promise<string | null> {
  if (!inFlight) {
    inFlight = doRefresh().finally(() => {
      inFlight = null;
    });
  }
  return inFlight;
}
