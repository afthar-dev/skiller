// The sign-in challenge lives in memory only, never in the URL or in storage.
// It survives client-side navigation from /sign-in to /sign-in/code and is lost on a hard reload.
export type Challenge = { challengeId: string; email: string };

let current: Challenge | null = null;
const listeners = new Set<() => void>();

export function setChallenge(next: Challenge | null): void {
  current = next;
  listeners.forEach((l) => l());
}

export function getChallenge(): Challenge | null {
  return current;
}

export function subscribeChallenge(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
