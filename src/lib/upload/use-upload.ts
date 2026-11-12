"use client";

import { useCallback, useId, useSyncExternalStore } from "react";
import type { UploadPurpose } from "./engine";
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
};

export type UseUpload = {
  start(file: File): void;
  /** Stops sending. Choosing the same file again continues from the parts that arrived. */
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

export function useUpload({ purpose, accept, maxBytes, orgId, slot }: UseUploadOptions): UseUpload {
  const engine = useUploadEngine();
  const ownSlot = useId();
  const key = slot ?? ownSlot;
  const snapshot = useSyncExternalStore(
    engine.store.subscribe,
    () => engine.store.get(key),
    () => engine.store.get(key),
  );
  const start = useCallback((file: File) => void engine.start(key, file, { purpose, accept, maxBytes, orgId }), [engine, key, purpose, accept, maxBytes, orgId]);
  const cancel = useCallback(() => engine.cancel(key), [engine, key]);
  const reset = useCallback(() => engine.store.reset(key), [engine, key]);
  return { start, cancel, reset, progress: snapshot.progress, state: snapshot.state, assetId: snapshot.assetId, error: snapshot.error, urls: snapshot.urls };
}
