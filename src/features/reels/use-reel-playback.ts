"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { attachHls } from "@/lib/hls";

/** A reel counts as on screen, and plays, from this share of it being visible. */
export const PLAY_VISIBILITY = 0.6;

// Sound is one choice for the whole visit: unmute on one reel and the next ones come with sound. A reload starts muted again.
let muted = true;
const muteListeners = new Set<() => void>();
export const getReelMuted = (): boolean => muted;
export function setReelMuted(value: boolean): void {
  if (muted === value) return;
  muted = value;
  muteListeners.forEach((l) => l());
}
const subscribeMuted = (l: () => void) => {
  muteListeners.add(l);
  return () => void muteListeners.delete(l);
};
/** The session's mute choice, and a way to flip it. */
export function useReelMuted(): [boolean, () => void] {
  const value = useSyncExternalStore(subscribeMuted, getReelMuted, () => true);
  return [value, useCallback(() => setReelMuted(!getReelMuted()), [])];
}

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
function subscribeReduced(l: () => void) {
  if (typeof window === "undefined" || !window.matchMedia) return () => undefined;
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener("change", l);
  return () => query.removeEventListener("change", l);
}
const reducedNow = () => typeof window !== "undefined" && !!window.matchMedia && window.matchMedia(REDUCED_MOTION).matches;
/** True when the visitor asked their system for less motion. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribeReduced, reducedNow, () => false);
}

type Intent = "auto" | "play" | "pause";

/**
 * Drives one reel's video. It plays only while at least 60% of it is on screen (and a tap can pause or start it); with reduced motion it
 * never starts by itself. The stream is loaded while the reel is on screen or `preload` (the next one) and released otherwise: the
 * video pauses and the hls.js instance is destroyed, so many swipes leave one playing video. Sound follows the session's mute choice.
 */
export function useReelPlayback(hlsUrl: string | null, preload = false) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [unsupported, setUnsupported] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [intent, setIntent] = useState<Intent>("auto");
  const [isMuted, toggleMute] = useReelMuted();
  const reduced = useReducedMotion();

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      const frame = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(frame);
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const last = entries[entries.length - 1];
        if (!last) return;
        const on = last.intersectionRatio >= PLAY_VISIBILITY;
        setVisible(on);
        // A tap's choice lasts for one stay on screen.
        if (!on) setIntent("auto");
      },
      { threshold: [0, PLAY_VISIBILITY, 1] },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const attached = !!hlsUrl && !failed && (visible || preload);
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !hlsUrl || !attached) return;
    const abort = new AbortController();
    let handle: { destroy(): void } | null = null;
    void attachHls(video, hlsUrl, {
      signal: abort.signal,
      config: { capLevelToPlayerSize: true, maxBufferLength: 10, maxMaxBufferLength: 20 },
      onReady: () => setReady(true),
      onFatal: () => setFailed(true),
      onUnsupported: () => setUnsupported(true),
    }).then((h) => {
      if (abort.signal.aborted) h?.destroy();
      else handle = h;
    });
    return () => {
      abort.abort();
      setReady(false);
      video.pause();
      handle?.destroy();
    };
  }, [hlsUrl, attached, attempt]);

  const intended = visible && (intent === "play" || (intent === "auto" && !reduced));
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !ready) return;
    if (!intended) {
      video.pause();
      return;
    }
    let cancelled = false;
    // An AbortError only means a pause() or a new load got in the way: nothing to do. A NotAllowedError is the browser refusing sound
    // without a gesture: fall back to muted and try once more. Any other rejection leaves the session's mute choice alone.
    void Promise.resolve(video.play()).catch((error: unknown) => {
      if ((error as { name?: string } | null)?.name !== "NotAllowedError" || cancelled) return;
      video.muted = true;
      setReelMuted(true);
      void Promise.resolve(video.play()).catch(() => undefined);
    });
    return () => {
      cancelled = true;
    };
  }, [intended, ready]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = isMuted;
  }, [isMuted]);

  const togglePlay = useCallback(() => setIntent(intended ? "pause" : "play"), [intended]);
  const retry = useCallback(() => {
    setFailed(false);
    setUnsupported(false);
    setAttempt((n) => n + 1);
  }, []);

  return { videoRef, containerRef, visible, ready, failed, unsupported, muted: isMuted, toggleMute, playing: intended, togglePlay, retry };
}
