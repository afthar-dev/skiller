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
// not always that: after a reconnect the stream can deliver m4 before the gap (m3) is fetched. So each thread keeps a watermark, moved only
// when the thread is known to be gap-free: by a catch-up (or the first page), and by stream events while the stream has been live since then.
const watermarks = new Map<string, string>();
const verified = new Set<string>();
// Counts the times the stream left live. A catch-up that began in an earlier epoch cannot vouch for the thread.
let epoch = 0;
export const streamEpoch = (): number => epoch;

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

/** The thread holds everything up to its newest message (a catch-up or first page just finished). */
export function markCaughtUp(conversationId: string, upTo?: string | null, startedInEpoch: number = epoch): void {
  const id = upTo ?? newestId(conversationId);
  if (!id) return;
  const old = watermarks.get(conversationId);
  if (!old || id > old) watermarks.set(conversationId, id);
  if (snapshot.status === "live" && startedInEpoch === epoch) verified.add(conversationId);
}

/** A message the live stream delivered: stored, and the watermark follows it while the thread is verified and the stream is live. */
export function ingest(conversationId: string, message: Message): void {
  addMessages(conversationId, [message]);
  if (snapshot.status === "live" && verified.has(conversationId)) {
    const old = watermarks.get(conversationId);
    if (!old || message.id > old) watermarks.set(conversationId, message.id);
  }
}

export function useThread(conversationId: string): readonly Message[] {
  return useSyncExternalStore(subscribe, () => getThread(conversationId), () => EMPTY);
}

export function setStreamStatus(status: StreamStatus): void {
  if (snapshot.status === status) return;
  // Leaving live: nothing is promised about what happens in the dark. Each thread must catch up before it is trusted again.
  if (snapshot.status === "live") {
    verified.clear();
    epoch++;
  }
  emit({ ...snapshot, status });
}
export const getStreamStatus = (): StreamStatus => snapshot.status;
export function useStreamStatus(): StreamStatus {
  return useSyncExternalStore(subscribe, () => snapshot.status, () => "connecting");
}

export function resetMessaging(): void {
  watermarks.clear();
  verified.clear();
  emit({ threads: new Map(), status: "connecting" });
}
