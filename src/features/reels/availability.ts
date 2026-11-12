"use client";

import { useSyncExternalStore } from "react";
import type { Reel } from "./types";

/**
 * What this visit knows is gone or hidden, so every screen agrees at once without waiting for a refetch:
 * - reels that turned out to be unavailable (hidden, removed or deleted while open), and
 * - creators the viewer just blocked or muted (their reels and comments vanish immediately).
 * It lives for the page visit only; the API stays the source of truth after a reload.
 */
type Snapshot = { unavailable: ReadonlySet<string>; creators: ReadonlySet<string> };

let snapshot: Snapshot = { unavailable: new Set(), creators: new Set() };
const listeners = new Set<() => void>();
const emit = (next: Snapshot) => {
  snapshot = next;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
const keyOf = (c: { id?: string | null; handle?: string | null }): string[] => [c.id ? `id:${c.id}` : "", c.handle ? `h:${c.handle.toLowerCase()}` : ""].filter(Boolean);

export function markReelUnavailable(id: string): void {
  if (snapshot.unavailable.has(id)) return;
  emit({ ...snapshot, unavailable: new Set(snapshot.unavailable).add(id) });
}

export function hideCreator(creator: { id?: string | null; handle?: string | null }): void {
  const next = new Set(snapshot.creators);
  keyOf(creator).forEach((k) => next.add(k));
  emit({ ...snapshot, creators: next });
}

/** Undoes `hideCreator` (a block that failed). */
export function showCreator(creator: { id?: string | null; handle?: string | null }): void {
  const next = new Set(snapshot.creators);
  keyOf(creator).forEach((k) => next.delete(k));
  emit({ ...snapshot, creators: next });
}

export function resetAvailability(): void {
  emit({ unavailable: new Set(), creators: new Set() });
}

export function useAvailability(): Snapshot {
  return useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
}

export const isCreatorHidden = (s: Snapshot, c: { id?: string | null; handle?: string | null }): boolean => keyOf(c).some((k) => s.creators.has(k));

/** A reel the viewer's own choices removed: its creator is blocked or muted. */
export const isReelHidden = (s: Snapshot, reel: Pick<Reel, "creator">): boolean => isCreatorHidden(s, reel.creator);

/** A reel that cannot be watched: not published any more, or found to be gone. */
export const isReelUnavailable = (s: Snapshot, reel: Pick<Reel, "id" | "status">): boolean => reel.status !== "PUBLISHED" || s.unavailable.has(reel.id);
