import { newIdempotencyKey } from "@/lib/api";

/**
 * One Idempotency-Key per user attempt. The same request (same `fingerprint`, a stand-in for the request body) keeps its key, so a
 * retry after a dropped connection is the server's replay and never a second order. A different request gets a new key, because the
 * server refuses one key with two bodies. `renew()` is "start over".
 */
export function createAttemptKeys(make: () => string = newIdempotencyKey) {
  let current: { fingerprint: string; key: string } | null = null;
  return {
    keyFor(fingerprint: string): string {
      if (!current || current.fingerprint !== fingerprint) current = { fingerprint, key: make() };
      return current.key;
    },
    renew(): void {
      current = null;
    },
  };
}
