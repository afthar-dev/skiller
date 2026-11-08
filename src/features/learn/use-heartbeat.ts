"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { api } from "@/lib/api";
import type { ProgressResult } from "./types";

/** While the video plays, tell the API where it is this often. */
export const HEARTBEAT_EVERY_MS = 15_000;
/** The API refuses a second heartbeat for a lesson within this time (429), so the client never sends one. */
export const HEARTBEAT_MIN_GAP_MS = 5_000;

type Options = { onResult?: (result: ProgressResult) => void };

/**
 * Reports video progress for a lesson: every 15 s while playing, and on pause, seek end, end of video, page hide and leaving the page.
 * Two sends are always at least 5 s apart: a send that would come too early waits for the gap (carrying the position at that time),
 * so a pause right after a tick is not lost. Only the page-hide send cannot wait; it is dropped if too early. The API credits the
 * watch time and decides completion; this never claims a lesson is done.
 */
export function useHeartbeat(lessonId: string, getPosition: () => number | null, options: Options = {}) {
  const getPositionRef = useRef(getPosition);
  const onResultRef = useRef(options.onResult);
  useEffect(() => {
    getPositionRef.current = getPosition;
    onResultRef.current = options.onResult;
  });

  const lastSent = useRef(Number.NEGATIVE_INFINITY);
  const lastPosition = useRef(0);
  const played = useRef(false);
  const playing = useRef(false);
  const interval = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const waiting = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const fire = useCallback(
    (keepalive: boolean) => {
      lastSent.current = Date.now();
      const positionSec = Math.min(86_400, Math.max(0, Math.floor(lastPosition.current)));
      api
        .PUT("/v1/learn/lessons/{id}/progress", { params: { path: { id: lessonId } }, body: { positionSec }, ...(keepalive ? { keepalive: true } : {}) })
        .then((res) => {
          if (res?.data) onResultRef.current?.(res.data);
        })
        .catch(() => {
          // A lost heartbeat only means the next one carries the position; nothing to show the learner.
        });
    },
    [lessonId],
  );

  const sendRef = useRef<(final?: boolean) => void>(() => undefined);
  const send = useCallback(
    (final = false) => {
      const position = getPositionRef.current();
      if (position !== null && Number.isFinite(position)) lastPosition.current = position;
      clearTimeout(waiting.current);
      const wait = lastSent.current + HEARTBEAT_MIN_GAP_MS - Date.now();
      if (wait > 0) {
        if (final) return;
        waiting.current = setTimeout(() => sendRef.current(), wait);
        return;
      }
      fire(final);
    },
    [fire],
  );

  useEffect(() => {
    sendRef.current = send;
  }, [send]);

  const onPlay = useCallback(() => {
    played.current = true;
    playing.current = true;
    clearInterval(interval.current);
    interval.current = setInterval(() => send(), HEARTBEAT_EVERY_MS);
  }, [send]);

  const stopTicking = useCallback(() => {
    playing.current = false;
    clearInterval(interval.current);
  }, []);

  const onPause = useCallback(() => {
    stopTicking();
    played.current = true;
    send();
  }, [send, stopTicking]);

  const onSeeked = useCallback(() => {
    played.current = true;
    send();
  }, [send]);

  const onEnded = useCallback(() => {
    stopTicking();
    played.current = true;
    send();
  }, [send, stopTicking]);

  useEffect(() => {
    const onHide = () => {
      if (played.current) send(true);
    };
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      clearInterval(interval.current);
      clearTimeout(waiting.current);
      // Moving to another lesson while the video plays: its last position still counts.
      if (playing.current && Date.now() - lastSent.current >= HEARTBEAT_MIN_GAP_MS) fire(true);
    };
  }, [send, fire]);

  return useMemo(() => ({ onPlay, onPause, onSeeked, onEnded }), [onPlay, onPause, onSeeked, onEnded]);
}
