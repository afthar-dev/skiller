"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { UploadEngine } from "./engine";

const UploadContext = createContext<UploadEngine | null>(null);

/**
 * Owns the upload engine for everything below it. Mount it high in the signed-in layout: uploads keep running while the member moves between
 * pages, and everything stops (polling included) when the member leaves the signed-in area.
 */
export function UploadProvider({ children, engine }: { children: ReactNode; engine?: UploadEngine }) {
  const [current] = useState(() => engine ?? new UploadEngine());
  // dispose() only stops running work, so the engine stays usable if React runs this effect twice (strict mode).
  useEffect(() => () => current.dispose(), [current]);
  return <UploadContext.Provider value={current}>{children}</UploadContext.Provider>;
}

export function useUploadEngine(): UploadEngine {
  const engine = useContext(UploadContext);
  if (!engine) throw new Error("useUpload must be used inside <UploadProvider>");
  return engine;
}
