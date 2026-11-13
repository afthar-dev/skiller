"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { api } from "@/lib/api";

/** The first beacon goes after this much watching: the API counts a view from 3 s. */
export const VIEW_AFTER_MS = 3_000;
/** Two beacons for one reel are never closer than this. */
export const VIEW_MIN_GAP_MS = 5_000;

type Mode = "now" | "hide" | "pagehide" | "leave";

// When a beacon last went out for a reel and the most seconds reported: kept per reel id outside the component, because the feed
// unmounts slides that are far away and a remount must still honour the 5 s gap.
const sentState = new Map<string, { last: number; best: number }>();
const stateOf = (reelId: string) => {
  let s = sentState.get(reelId);
  if (!s) sentState.set(reelId, (s = { last: Number.NEGATIVE_INFINITY, best: 0 }));
  return s;
};
/** Forgets what was sent (tests, and a clean start). */
export function resetViewBeacons(): void {
  sentState.clear();
}

function deliver(reelId: string, sec: number, keepalive: boolean) {
  const state = stateOf(reelId);
  state.last = Date.now();
  state.best = sec;
  api
    .POST("/v1/reels/{id}/views", { params: { path: { id: reelId } }, body: { watchedSec: sec }, ...(keepalive ? { keepalive: true } : {}) })
    .catch(() => {
      // A lost beacon costs one view at most; nothing to show the viewer.
    });
}

/** Sends when the 5 s gap allows, else waits for it; checked again on every wake-up since another instance may have sent meanwhile. */
function deliverWhenAllowed(reelId: string, sec: number) {
  const state = stateOf(reelId);
  if (sec <= state.best) return;
  const wait = state.last + VIEW_MIN_GAP_MS - Date.now();
  if (wait <= 0) return deliver(reelId, sec, false);
  setTimeout(() => deliverWhenAllowed(reelId, sec), wait);
}

/**
 * Tells the API how long a reel has been watched. `onPlay` is the video's `playing` event (a frame is on screen), `onPause`/`onWaiting` its pause and buffering; the clock only runs while it really plays.
 * The first beacon goes at 3 s of watching, later ones on pause, when the tab is hidden, on page hide and on leaving, each carrying the
 * best (longest) seconds so far and only when that is more than the API already has. Two beacons are at least 5 s apart: one that would
 * come too early waits for the gap (also after the reel is left), except at page hide, where there is no later.
 * One instance per reel; the API counts a viewer once per day and caps the seconds at the video length, so looping is harmless.
 */
export function useViewBeacon(reelId: string) {
  const acc = useRef(0);
  const startedAt = useRef<number | null>(null);
  const first = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const waiting = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const watchedSec = useCallback(() => {
    const ms = acc.current + (startedAt.current === null ? 0 : Date.now() - startedAt.current);
    return Math.round(ms / 100) / 10;
  }, []);

  const sendRef = useRef<(mode?: Mode) => void>(() => undefined);
  const send = useCallback(
    (mode: Mode = "now") => {
      clearTimeout(waiting.current);
      const state = stateOf(reelId);
      const sec = watchedSec();
      if (sec < VIEW_AFTER_MS / 1000 || sec <= state.best) return;
      const wait = state.last + VIEW_MIN_GAP_MS - Date.now();
      if (wait <= 0) return deliver(reelId, sec, mode !== "now");
      // The page is going away: nothing can wait, and the rule is kept over the seconds.
      if (mode === "pagehide") return;
      if (mode === "leave") {
        // The component is going away, so this timer is not tracked; it sends the seconds as they stand now.
        deliverWhenAllowed(reelId, sec);
        return;
      }
      // Also when the tab is only hidden: timers still run there, so the seconds go out once the gap has passed.
      waiting.current = setTimeout(() => sendRef.current(), wait);
    },
    [reelId, watchedSec],
  );
  useEffect(() => {
    sendRef.current = send;
  }, [send]);

  const onPlay = useCallback(() => {
    if (startedAt.current === null) startedAt.current = Date.now();
    if (stateOf(reelId).best === 0) {
      clearTimeout(first.current);
      first.current = setTimeout(() => sendRef.current(), Math.max(0, VIEW_AFTER_MS - acc.current));
    }
  }, [reelId]);

  const stopClock = useCallback(() => {
    clearTimeout(first.current);
    if (startedAt.current !== null) {
      acc.current += Date.now() - startedAt.current;
      startedAt.current = null;
    }
  }, []);

  const onPause = useCallback(() => {
    stopClock();
    send();
  }, [send, stopClock]);

  useEffect(() => {
    const onHide = () => send("pagehide");
    const onVisibility = () => {
      if (document.visibilityState === "hidden") send("hide");
    };
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onVisibility);
      // Leaving while it plays (swiped away, page closed): the seconds so far still count.
      stopClock();
      send("leave");
    };
  }, [send, stopClock]);

  return useMemo(() => ({ onPlay, onPause, onWaiting: stopClock }), [onPlay, onPause, stopClock]);
}
