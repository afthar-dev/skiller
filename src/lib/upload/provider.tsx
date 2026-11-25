"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { onSessionEnded } from "@/features/auth";
import { UploadEngine } from "./engine";

const UploadContext = createContext<UploadEngine | null>(null);

/**
 * Owns the upload engine for everything below it. Mounted once at the root, above the member and studio layouts: uploads keep running while the
 * member moves between pages and areas, and the browser asks before the tab is closed while a file is still going up. Everything stops
 * (polling included) when the app itself is torn down.
 */
export function UploadProvider({ children, engine }: { children: ReactNode; engine?: UploadEngine }) {
  const [current] = useState(() => engine ?? new UploadEngine());
  // dispose() only stops running work, so the engine stays usable if React runs this effect twice (strict mode).
  useEffect(() => () => current.dispose(), [current]);
  // Whatever was being sent, and every finished slot (a reel waiting to be posted), belongs to the member who left.
  useEffect(() => onSessionEnded(() => current.reset()), [current]);
  useEffect(() => {
    // Closing the tab mid-upload loses what was sent since the last finished part, so ask first. Only while bytes are actually going up.
    const ask = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    let asking = false;
    const sync = () => {
      const should = current.store.hasUploading();
      if (should && !asking) window.addEventListener("beforeunload", ask);
      else if (!should && asking) window.removeEventListener("beforeunload", ask);
      asking = should;
    };
    sync();
    const unsubscribe = current.store.subscribe(sync);
    return () => {
      unsubscribe();
      window.removeEventListener("beforeunload", ask);
    };
  }, [current]);
  return <UploadContext.Provider value={current}>{children}</UploadContext.Provider>;
}

export function useUploadEngine(): UploadEngine {
  const engine = useContext(UploadContext);
  if (!engine) throw new Error("useUpload must be used inside <UploadProvider>");
  return engine;
}
