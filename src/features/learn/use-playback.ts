"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api, unwrap } from "@/lib/api";

/** Refetch this long before the token expires, so the swap happens while the old one still works. */
export const REFRESH_LEAD_MS = 60_000;
/** After a network failure while refreshing, try again after this. */
const RETRY_MS = 10_000;

/**
 * The signed HLS manifest URL for a lesson video, kept fresh: tokens last 10 minutes, so the URL is fetched again 60 s before
 * `expiresAt`. `onDenied()` is for the player to call when the gate answers 403 on a request: it refetches once, and a second denial
 * (with no `onHealthy()` in between) becomes `error`. `watermark` is the text the API wants shown faintly over the picture. A network failure while refreshing keeps the old URL and tries again.
 * One asset per mounted component: key the component by the lesson, so a new asset starts from a clean state.
 */
export function usePlayback(assetId: string | null) {
  const [manifestUrl, setManifestUrl] = useState<string | null>(null);
  const [watermark, setWatermark] = useState<string | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const expiresAt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const deniedOnce = useRef(false);
  const generation = useRef(0);

  const fetchRef = useRef<() => Promise<void>>(async () => undefined);
  const fetchGrant = useCallback(async (): Promise<void> => {
    if (!assetId) return;
    const mine = generation.current;
    clearTimeout(timer.current);
    const schedule = (ms: number) => {
      timer.current = setTimeout(() => void fetchRef.current(), Math.max(0, ms));
    };
    try {
      const grant = unwrap(await api.GET("/v1/media/{id}/playback", { params: { path: { id: assetId } } }));
      if (mine !== generation.current) return;
      expiresAt.current = Date.parse(grant.expiresAt);
      setManifestUrl(grant.manifestUrl);
      setWatermark(grant.watermark);
      setError(null);
      schedule(expiresAt.current - Date.now() - REFRESH_LEAD_MS);
    } catch (e) {
      if (mine !== generation.current) return;
      const stillValid = Date.now() < expiresAt.current;
      if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429) {
        setError(e);
      } else if (stillValid) {
        schedule(RETRY_MS);
      } else {
        setError(e instanceof ApiError ? e : new ApiError({ status: 0, code: "NETWORK", message: "Could not reach the server" }));
      }
    }
  }, [assetId]);

  useEffect(() => {
    fetchRef.current = fetchGrant;
  }, [fetchGrant]);

  useEffect(() => {
    generation.current += 1;
    expiresAt.current = 0;
    deniedOnce.current = false;
    let live = true;
    queueMicrotask(() => {
      if (live) void fetchRef.current();
    });
    return () => {
      live = false;
      generation.current += 1;
      clearTimeout(timer.current);
    };
  }, [fetchGrant]);

  const onDenied = useCallback(async (): Promise<void> => {
    if (deniedOnce.current) {
      setError(new ApiError({ status: 403, code: "FORBIDDEN", message: "The video server refused this playback token" }));
      return;
    }
    deniedOnce.current = true;
    await fetchGrant();
  }, [fetchGrant]);

  const onHealthy = useCallback(() => {
    deniedOnce.current = false;
  }, []);

  return { manifestUrl, watermark, error, refresh: fetchGrant, onDenied, onHealthy };
}
