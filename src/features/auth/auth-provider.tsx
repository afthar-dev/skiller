"use client";

import { useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ApiError, api, onSessionLost, refreshSession, setAccessToken, unwrap } from "@/lib/api";
import { SessionContext, type Me, type Session } from "./use-session";

const CHANNEL = "skiller-auth";

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();

  const [status, setStatus] = useState<Session["status"]>("loading");
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [sessionLost, setSessionLost] = useState(false);
  // The page the member signed out from. They are "signing out" only while still on it; once the app moves on, the gate applies again.
  const [signedOutFrom, setSignedOutFrom] = useState<string | null>(null);
  const signingOut = signedOutFrom !== null && signedOutFrom === pathname;

  const statusRef = useRef(status);
  const pathRef = useRef(pathname);
  useEffect(() => {
    statusRef.current = status;
    pathRef.current = pathname;
  });
  const redirected = useRef(false);
  const channel = useRef<BroadcastChannel | null>(null);
  const started = useRef(false);

  const load = useCallback(async (withRefresh: boolean) => {
    try {
      if (withRefresh) {
        const token = await refreshSession();
        if (!token) {
          setMe(null);
          setError(null);
          setStatus("signedOut");
          return;
        }
      }
      const data = unwrap(await api.GET("/v1/me")) as Me;
      redirected.current = false;
      setSignedOutFrom(null);
      setMe(data);
      setError(null);
      setSessionLost(false);
      setStatus("signedIn");
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        setMe(null);
        setStatus("signedOut");
      } else {
        // Network trouble or a 5xx: the session may be fine, so do not sign out.
        setError(e);
      }
    }
  }, []);

  const endSession = useCallback(
    (lost: boolean) => {
      setAccessToken(null);
      setMe(null);
      setStatus("signedOut");
      queryClient.clear();
      if (!lost || redirected.current) return;
      redirected.current = true;
      setSessionLost(true);
      const here = pathRef.current ?? "/";
      if (here.startsWith("/sign-in")) return;
      const next = encodeURIComponent(here + (typeof window === "undefined" ? "" : window.location.search));
      router.replace(`/sign-in?next=${next}&reason=signed-out`);
    },
    [queryClient, router],
  );

  // Restore the session once on load.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load(true);
  }, [load]);

  // A refresh that fails with 401 while we believed we were signed in means the session is gone.
  useEffect(() => {
    return onSessionLost(() => {
      if (statusRef.current === "signedIn") endSession(true);
    });
  }, [endSession]);

  // Sign out in this tab when another tab signs out.
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const bc = new BroadcastChannel(CHANNEL);
    channel.current = bc;
    bc.onmessage = (event) => {
      if (event.data === "signed-out" && statusRef.current === "signedIn") endSession(true);
    };
    return () => {
      bc.close();
      channel.current = null;
    };
  }, [endSession]);

  const signOut = useCallback(async () => {
    // From here on this is a deliberate sign-out, not a lost session: even if the server already ended the session
    // (the member just revoked this device) the failed calls below must not send them to sign-in with a notice.
    redirected.current = true;
    setSignedOutFrom(pathRef.current ?? "/"); // tells RequireAuth not to send the member to sign-in on the way out
    try {
      await api.POST("/v1/auth/logout");
    } catch {
      // The local session ends even if the server could not be reached.
    }
    endSession(false);
    channel.current?.postMessage("signed-out");
    router.replace("/");
  }, [endSession, router]);

  const value = useMemo<Session>(
    () => ({
      status,
      me,
      error,
      sessionLost,
      signingOut,
      can: (permission: string) => me?.permissions.includes(permission) ?? false,
      signOut,
      reload: () => load(false),
      retry: () => {
        setError(null);
        setStatus("loading");
        return load(true);
      },
    }),
    [status, me, error, sessionLost, signingOut, signOut, load],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
