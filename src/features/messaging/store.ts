"use client";

import { useSyncExternalStore } from "react";
import type { StreamStatus } from "./stream";
import { compareMessages, type Message } from "./types";

/**
 * What this tab knows of each thread, in one place: messages arrive from the first page, "load earlier", the live stream, the polling
 * fallback and the send response, and each is merged by message id (never twice) and kept in order (API timestamp, then id).
 * It lives for the page visit; a session ending empties it (see session-reset.ts).
 */
type Snapshot = { threads: ReadonlyMap<string, readonly Message[]>; status: StreamStatus };

// Catching up asks the API for "everything after id X", so X must be a point up to which this tab holds every message. The newest id held is
// not always that: the stream can deliver m4 while m3 was lost (a reconnect gap, or a push the server dropped). So each thread keeps a
// watermark that moves only with what the API itself returned in order: a catch-up or the first page. Stream events never move it; a
// message already held is simply fetched again and merged by id.
const watermarks = new Map<string, string>();

const EMPTY: readonly Message[] = Object.freeze([]);
let snapshot: Snapshot = { threads: new Map(), status: "connecting" };
const listeners = new Set<() => void>();
const emit = (next: Snapshot) => {
  snapshot = next;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

const same = (a: Message, b: Message) => a.status === b.status && a.body === b.body && a.createdAt === b.createdAt;

/** Merges messages into a thread. Returns true when something new or changed was added. */
export function addMessages(conversationId: string, incoming: readonly Message[]): boolean {
  const current = snapshot.threads.get(conversationId) ?? EMPTY;
  const byId = new Map(current.map((m) => [m.id, m]));
  let changed = false;
  for (const m of incoming) {
    if (m.conversationId !== conversationId) continue;
    const had = byId.get(m.id);
    if (had && same(had, m)) continue;
    byId.set(m.id, m);
    changed = true;
  }
  if (!changed) return false;
  const threads = new Map(snapshot.threads);
  threads.set(conversationId, [...byId.values()].sort(compareMessages));
  emit({ ...snapshot, threads });
  return true;
}

export const getThread = (conversationId: string): readonly Message[] => snapshot.threads.get(conversationId) ?? EMPTY;

/** The greatest message id held for the thread: what `?after=` is asked with (the API orders by id). */
export function newestId(conversationId: string): string | null {
  let best: string | null = null;
  for (const m of getThread(conversationId)) if (best === null || m.id > best) best = m.id;
  return best;
}

/** Where `?after=` starts from: the watermark, else the newest id held. */
export const catchUpFrom = (conversationId: string): string | null => watermarks.get(conversationId) ?? newestId(conversationId);

export const hasWatermark = (conversationId: string): boolean => watermarks.has(conversationId);

/** The thread holds everything up to `upTo`: the last id a catch-up (or the first page) got back from the API. */
export function markCaughtUp(conversationId: string, upTo: string | null): void {
  if (!upTo) return;
  const old = watermarks.get(conversationId);
  if (!old || upTo > old) watermarks.set(conversationId, upTo);
}

/** A message the live stream delivered: stored, nothing more. (The watermark is not moved by it; see above.) */
export function ingest(conversationId: string, message: Message): void {
  addMessages(conversationId, [message]);
}

export function useThread(conversationId: string): readonly Message[] {
  return useSyncExternalStore(subscribe, () => getThread(conversationId), () => EMPTY);
}

export function setStreamStatus(status: StreamStatus): void {
  if (snapshot.status === status) return;
  emit({ ...snapshot, status });
}
export const getStreamStatus = (): StreamStatus => snapshot.status;
export function useStreamStatus(): StreamStatus {
  return useSyncExternalStore(subscribe, () => snapshot.status, () => "connecting");
}

export function resetMessaging(): void {
  watermarks.clear();
  emit({ threads: new Map(), status: "connecting" });
}
