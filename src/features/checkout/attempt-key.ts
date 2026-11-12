import { newIdempotencyKey } from "@/lib/api";

type Attempt = { fingerprint: string; key: string };

/** Where an unfinished attempt is kept between page loads. Only the key and a digest of the request go in, never the request. */
export type AttemptStore = {
  read(): { digest: string; key: string } | null;
  write(value: { digest: string; key: string } | null): void;
};

/** A short, non-reversible-enough stand-in for the request: enough to tell "the same request" from "another one", not to read it back. */
const digest = (text: string): string => {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
};

/** An {@link AttemptStore} in `sessionStorage` (this tab only, gone when it closes). Blocked or full storage just means nothing is kept. */
export function sessionAttemptStore(name: string): AttemptStore {
  return {
    read() {
      try {
        const raw = sessionStorage.getItem(name);
        const v = raw ? (JSON.parse(raw) as { digest?: unknown; key?: unknown }) : null;
        return v && typeof v.digest === "string" && typeof v.key === "string" ? { digest: v.digest, key: v.key } : null;
      } catch {
        return null;
      }
    },
    write(value) {
      try {
        if (value) sessionStorage.setItem(name, JSON.stringify(value));
        else sessionStorage.removeItem(name);
      } catch {
        // Nothing is kept; the attempt still works for as long as this page lives.
      }
    },
  };
}

/**
 * One Idempotency-Key per user attempt. The same request (same `fingerprint`, a stand-in for the request body) keeps its key, so a
 * retry after a dropped connection is the server's replay and never a second order. A different request gets a new key, because the
 * server refuses one key with two bodies. `renew()` is "start over".
 * With a `store`, an attempt that was not finished also survives the page being left and opened again.
 */
export function createAttemptKeys(make: () => string = newIdempotencyKey, store?: AttemptStore) {
  let current: Attempt | null = null;
  const safe = <T,>(run: () => T, fallback: T): T => {
    try {
      return run();
    } catch {
      return fallback;
    }
  };
  return {
    keyFor(fingerprint: string): string {
      if (current && current.fingerprint === fingerprint) return current.key;
      const kept = store ? safe(() => store.read(), null) : null;
      const key = kept && kept.digest === digest(fingerprint) ? kept.key : make();
      current = { fingerprint, key };
      if (store) safe(() => store.write({ digest: digest(fingerprint), key }), undefined);
      return key;
    },
    renew(): void {
      current = null;
      if (store) safe(() => store.write(null), undefined);
    },
  };
}
