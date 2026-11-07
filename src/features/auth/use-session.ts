"use client";

import { createContext, useContext } from "react";
import type { paths } from "@/lib/api";

/** The generated `GET /v1/me` body. */
export type Me = paths["/v1/me"]["get"]["responses"]["200"]["content"]["application/json"];

export type Session = {
  status: "loading" | "signedIn" | "signedOut";
  me: Me | null;
  /** Set when loading the session failed for a reason other than "not signed in" (network, 5xx). */
  error: unknown;
  /** True once a signed-in session was lost and the provider already redirected to sign-in. */
  sessionLost: boolean;
  /** True from the moment the member chooses to sign out until the app has left the page they were on. */
  signingOut: boolean;
  can(permission: string): boolean;
  /** Ends the session on the server, then here. Resolves false (and tells the member) when the server could not be reached, leaving them signed in. */
  signOut(): Promise<boolean>;
  /** Re-reads `GET /v1/me` with the current access token (used right after sign-in and profile edits). */
  reload(): Promise<void>;
  /** Retries the whole restore (refresh, then `/v1/me`). */
  retry(): Promise<void>;
};

export const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession must be used inside <AuthProvider>");
  return session;
}
