"use client";

import { useSyncExternalStore } from "react";

/**
 * The API has no list of a creator's own reels in every state (the profile list shows only published ones), so the Studio remembers
 * the reels this browser posted until they are live, and asks about each by id. Kept per member in this browser only; losing it costs
 * nothing but the early view of a reel that is not published yet.
 */
const MAX = 40;
const listeners = new Set<() => void>();
let cache = new Map<string, string[]>();

const keyOf = (userId: string) => `skiller:studio-reels:${userId}`;

function read(userId: string): string[] {
  const hit = cache.get(userId);
  if (hit) return hit;
  let ids: string[] = [];
  try {
    const raw = window.localStorage.getItem(keyOf(userId));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) ids = parsed.filter((x): x is string => typeof x === "string").slice(0, MAX);
  } catch {
    // Storage blocked or damaged: start empty.
  }
  cache.set(userId, ids);
  return ids;
}

function write(userId: string, ids: string[]): void {
  cache.set(userId, ids);
  try {
    window.localStorage.setItem(keyOf(userId), JSON.stringify(ids));
  } catch {
    // Blocked storage: the list lives for this visit only.
  }
  listeners.forEach((l) => l());
}

export function addPendingReel(userId: string, id: string): void {
  const ids = read(userId);
  if (!ids.includes(id)) write(userId, [id, ...ids].slice(0, MAX));
}

export function removePendingReel(userId: string, id: string): void {
  const ids = read(userId);
  if (ids.includes(id)) write(userId, ids.filter((x) => x !== id));
}

export function resetPendingReels(): void {
  cache = new Map();
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
const NONE: string[] = [];

/** Ids of the reels this browser posted that the Studio still follows. */
export function usePendingReelIds(userId: string | undefined): string[] {
  return useSyncExternalStore(
    subscribe,
    () => (userId ? read(userId) : NONE),
    () => NONE,
  );
}
