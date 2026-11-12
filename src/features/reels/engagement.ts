"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { api, unwrap } from "@/lib/api";
import { env } from "@/lib/env";
import type { Reel } from "./types";

/**
 * Likes, saves and shares of every reel the viewer touched, shared by all screens that show the reel.
 *
 * A tap changes what is shown at once (the "wanted" state). One request per reel and kind is in flight at a time; when it answers, the
 * loop sends the next one only if the wanted state still differs from what the API confirmed. So any run of fast taps ends in the state the
 * last tap asked for, in as few requests as possible, and a failure puts the last confirmed state back. After it settles the counters
 * are the API's own numbers, and they are never shown below zero.
 */

export type EngagementView = {
  liked: boolean;
  likeCount: number;
  saved: boolean;
  saveCount: number;
  shareCount: number;
  commentCount: number;
};

type Entry = {
  liked: boolean; // confirmed by the API
  likes: number;
  wantLiked: boolean;
  saved: boolean;
  saves: number;
  wantSaved: boolean;
  shares: number;
  comments: number;
  seeded: { liked: boolean; saved: boolean };
  running: { like: boolean; save: boolean };
  sharing: boolean;
  view: EngagementView;
};

const entries = new Map<string, Entry>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
const nonNegative = (n: number) => Math.max(0, Math.trunc(n));

function viewOf(e: Entry): EngagementView {
  return {
    liked: e.wantLiked,
    // The optimistic number: the confirmed count moved by what the wanted state adds or removes.
    likeCount: nonNegative(e.likes + (e.wantLiked ? 1 : 0) - (e.liked ? 1 : 0)),
    saved: e.wantSaved,
    saveCount: nonNegative(e.saves + (e.wantSaved ? 1 : 0) - (e.saved ? 1 : 0)),
    shareCount: nonNegative(e.shares),
    commentCount: nonNegative(e.comments),
  };
}

function refresh(e: Entry): void {
  e.view = viewOf(e);
  notify();
}

export function viewFromReel(reel: Reel): EngagementView {
  return {
    liked: !!reel.likedByMe,
    likeCount: nonNegative(reel.counts.likes),
    saved: !!reel.savedByMe,
    saveCount: nonNegative(reel.counts.saves),
    shareCount: nonNegative(reel.counts.shares),
    commentCount: nonNegative(reel.counts.comments),
  };
}

function make(reel: Reel): Entry {
  const liked = !!reel.likedByMe;
  const saved = !!reel.savedByMe;
  const e: Entry = {
    liked,
    likes: nonNegative(reel.counts.likes),
    wantLiked: liked,
    saved,
    saves: nonNegative(reel.counts.saves),
    wantSaved: saved,
    shares: nonNegative(reel.counts.shares),
    comments: nonNegative(reel.counts.comments),
    seeded: { liked, saved },
    running: { like: false, save: false },
    sharing: false,
    view: { liked, likeCount: 0, saved, saveCount: 0, shareCount: 0, commentCount: 0 },
  };
  e.view = viewOf(e);
  return e;
}

/**
 * Takes in what a fresher copy of the reel says (for example the viewer's own copy arriving after the public one). Untouched while a
 * request for that kind is in flight, so a late copy never undoes a tap.
 */
export function seedEngagement(reel: Reel): void {
  const e = entries.get(reel.id);
  if (!e) {
    entries.set(reel.id, make(reel));
    notify();
    return;
  }
  let changed = false;
  const liked = !!reel.likedByMe;
  const saved = !!reel.savedByMe;
  // Only news about the viewer counts (a copy that says something other than the last copy did), and never while a tap is pending.
  if (!e.running.like && e.wantLiked === e.liked && liked !== e.seeded.liked && liked !== e.liked) {
    e.liked = e.wantLiked = liked;
    e.likes = nonNegative(reel.counts.likes);
    changed = true;
  }
  if (!e.running.save && e.wantSaved === e.saved && saved !== e.seeded.saved && saved !== e.saved) {
    e.saved = e.wantSaved = saved;
    e.saves = nonNegative(reel.counts.saves);
    changed = true;
  }
  e.seeded = { liked, saved };
  if (changed) refresh(e);
}

/** A comment was added (+1) or removed (-1) by this viewer: the count on the comment button follows at once. */
export function adjustCommentCount(reel: Reel, delta: number): void {
  if (!entries.has(reel.id)) entries.set(reel.id, make(reel));
  const e = entries.get(reel.id)!;
  e.comments = nonNegative(e.comments + delta);
  refresh(e);
}

export function resetEngagement(): void {
  entries.clear();
  notify();
}

export type EngagementKind = "like" | "save";

/** Sends requests until what the API confirmed matches what the viewer last asked for. Resolves with the error that stopped it, if any. */
async function settle(reel: Reel, kind: EngagementKind): Promise<unknown> {
  const e = entries.get(reel.id)!;
  e.running[kind] = true;
  const params = { params: { path: { id: reel.id } } };
  try {
    for (;;) {
      const want = kind === "like" ? e.wantLiked : e.wantSaved;
      const have = kind === "like" ? e.liked : e.saved;
      if (want === have) return null;
      try {
        if (kind === "like") {
          const state = unwrap(want ? await api.PUT("/v1/reels/{id}/like", params) : await api.DELETE("/v1/reels/{id}/like", params));
          e.liked = state.liked;
          e.likes = nonNegative(state.likeCount);
        } else {
          const state = unwrap(want ? await api.PUT("/v1/reels/{id}/save", params) : await api.DELETE("/v1/reels/{id}/save", params));
          e.saved = state.saved;
          e.saves = nonNegative(state.saveCount);
        }
        refresh(e);
      } catch (error) {
        // Back to what the API last confirmed; the taps made meanwhile are given up with the failed one.
        if (kind === "like") e.wantLiked = e.liked;
        else e.wantSaved = e.saved;
        refresh(e);
        return error;
      }
    }
  } finally {
    e.running[kind] = false;
  }
}

/**
 * Flips like or save for the viewer. Resolves null when everything asked for was confirmed, or with the error of the request that failed
 * (the state is already rolled back by then). Safe to call many times in a row.
 */
export async function toggleEngagement(reel: Reel, kind: EngagementKind): Promise<unknown> {
  if (!entries.has(reel.id)) entries.set(reel.id, make(reel));
  const e = entries.get(reel.id)!;
  if (kind === "like") e.wantLiked = !e.wantLiked;
  else e.wantSaved = !e.wantSaved;
  refresh(e);
  // The loop already running picks the new wish up when its request answers.
  if (e.running[kind]) return null;
  return settle(reel, kind);
}

export type ShareOutcome = "shared" | "copied" | "cancelled" | "failed" | "busy";

/** The link a share carries: the reel's own page. */
export const reelUrl = (id: string): string => `${env.siteUrl}/reels/${id}`;

async function copyLink(url: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(url);
    return true;
  } catch {
    return false;
  }
}

/**
 * Shares a reel's link: the device's share sheet where the browser has one, else the link is copied. The share is recorded with the API
 * once per tap (not when the sheet is dismissed, not when copying failed, and a second tap while this one is running does nothing).
 */
export async function shareReel(reel: Reel): Promise<ShareOutcome> {
  if (!entries.has(reel.id)) entries.set(reel.id, make(reel));
  const e = entries.get(reel.id)!;
  if (e.sharing) return "busy";
  e.sharing = true;
  try {
    const url = reelUrl(reel.id);
    let outcome: ShareOutcome;
    let channel: "other" | "copy_link";
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: reel.caption.trim().slice(0, 80) || "A reel on Skiller", url });
        outcome = "shared";
        channel = "other";
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
        if (!(await copyLink(url))) return "failed";
        outcome = "copied";
        channel = "copy_link";
      }
    } else {
      if (!(await copyLink(url))) return "failed";
      outcome = "copied";
      channel = "copy_link";
    }
    try {
      const result = unwrap(await api.POST("/v1/reels/{id}/shares", { params: { path: { id: reel.id } }, body: { channel } }));
      e.shares = nonNegative(result.shareCount);
      refresh(e);
    } catch {
      // The share itself worked; only the count is behind.
    }
    return outcome;
  } finally {
    e.sharing = false;
  }
}

/** What to show for a reel's likes, saves and shares, and keep it up to date with taps from anywhere. */
export function useEngagement(reel: Reel): EngagementView {
  useEffect(() => seedEngagement(reel), [reel]);
  const stored = useSyncExternalStore(
    subscribe,
    () => entries.get(reel.id)?.view ?? null,
    () => null,
  );
  const fallback = useMemo(() => viewFromReel(reel), [reel]);
  return stored ?? fallback;
}
