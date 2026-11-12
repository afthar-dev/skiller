"use client";

import { useCallback, useEffect, useId, useRef, useSyncExternalStore } from "react";
import type { OnReady, UploadPurpose } from "./engine";
import { useUploadEngine } from "./provider";
import type { UploadState } from "./store";

export type UseUploadOptions = {
  purpose: UploadPurpose;
  /** Same format as a file input's `accept`: "image/*", "video/mp4,video/webm". */
  accept?: string;
  maxBytes?: number;
  /** Upload for an organization's course. */
  orgId?: string;
  /**
   * Names the upload. Two mounts that use the same slot see the same upload, so a field that is left and opened again shows the one still
   * running. Defaults to one slot per hook instance.
   */
  slot?: string;
  /**
   * Runs once when the API reports the upload READY, from the engine: also when this screen is closed by then. The slot is emptied afterwards,
   * so a screen that mounts later does not attach the same asset again.
   */
  onReady?: OnReady;
};

export type UseUpload = {
  start(file: File): void;
  /** Gives up an unfinished upload and tells the API to drop it; choosing the same file again starts a new one. */
  cancel(): void;
  /** Forgets a finished or failed upload so the field is empty again. */
  reset(): void;
  /** 0 to 1. */
  progress: number;
  state: UploadState;
  assetId: string | null;
  error: string | null;
  /** Public URLs once ready (images and trailers). */
  urls: Record<string, string> | null;
};

export function useUpload({ purpose, accept, maxBytes, orgId, slot, onReady }: UseUploadOptions): UseUpload {
  const engine = useUploadEngine();
  const ownSlot = useId();
  const key = slot ?? ownSlot;
  const snapshot = useSyncExternalStore(
    engine.store.subscribe,
    () => engine.store.get(key),
    () => engine.store.get(key),
  );
  // The engine may call this after the component is gone, so it reads the latest handler from a ref that lives with the hook instance.
  const handler = useRef(onReady);
  useEffect(() => {
    handler.current = onReady;
  }, [onReady]);
  const hasHandler = onReady !== undefined;
  const start = useCallback(
    (file: File) => void engine.start(key, file, { purpose, accept, maxBytes, orgId }, hasHandler ? (assetId, urls) => handler.current?.(assetId, urls) : undefined),
    [engine, key, purpose, accept, maxBytes, orgId, hasHandler],
  );
  const cancel = useCallback(() => engine.cancel(key), [engine, key]);
  const reset = useCallback(() => engine.store.reset(key), [engine, key]);
  return { start, cancel, reset, progress: snapshot.progress, state: snapshot.state, assetId: snapshot.assetId, error: snapshot.error, urls: snapshot.urls };
}
