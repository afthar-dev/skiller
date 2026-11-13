/**
 * Lets other features forget what belongs to the member who just left. `AuthProvider` tells them whenever a session ends (signed out,
 * lost, or ended in another tab), so a person at the same computer never inherits the last member's in-page state.
 */
const listeners = new Set<() => void>();

/** Calls `listener` every time a session ends. Returns a way to stop. */
export function onSessionEnded(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function emitSessionEnded(): void {
  listeners.forEach((l) => l());
}
