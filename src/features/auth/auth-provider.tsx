"use client";

import { useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ApiError, api, onIdentityChanged, onSessionLost, refreshSession, setAccessToken, unwrap } from "@/lib/api";
import { emitSessionEnded } from "./session-events";
import { SessionContext, type Me, type Session } from "./use-session";

const CHANNEL = "skiller-auth";

/** True when the server ended (or had already ended) the session. */
async function tryLogout(): Promise<boolean> {
  try {
    const { response } = await api.POST("/v1/auth/logout");
    return (response.status >= 200 && response.status < 300) || response.status === 401;
  } catch {
    return false;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();

  const [status, setStatus] = useState<Session["status"]>("loading");
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<unknown>(null);
  // The page a session was lost on, and the page the member signed out from. Each means "the app is already on its way elsewhere" only
  // while the app is still on that page: once it has moved on (and when Back returns to it) the sign-in gate applies again.
  const [lostFrom, setLostFrom] = useState<string | null>(null);
  const [signedOutFrom, setSignedOutFrom] = useState<string | null>(null);
  const sessionLost = lostFrom !== null && lostFrom === pathname;
  const signingOut = signedOutFrom !== null && signedOutFrom === pathname;
  // Adjusting state while rendering (not in an effect): the first render on a new page ends both.
  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    if (lostFrom !== null) setLostFrom(null);
    if (signedOutFrom !== null) setSignedOutFrom(null);
  }

  const statusRef = useRef(status);
  const meRef = useRef(me);
  const pathRef = useRef(pathname);
  useEffect(() => {
    statusRef.current = status;
    meRef.current = me;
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
      // Signed in here (not just restored on load) as someone new: tell the other tabs, which may still hold another member's state.
      if (!withRefresh && meRef.current?.user.id !== data.user.id) channel.current?.postMessage(`signed-in:${data.user.id}`);
      redirected.current = false;
      setSignedOutFrom(null);
      setMe(data);
      setError(null);
      setLostFrom(null);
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
      emitSessionEnded();
      if (!lost || redirected.current) return;
      redirected.current = true;
      const here = pathRef.current ?? "/";
      setLostFrom(here);
      if (here.startsWith("/sign-in")) return;
      const next = encodeURIComponent(here + (typeof window === "undefined" ? "" : window.location.search));
      router.replace(`/sign-in?next=${next}&reason=signed-out`);
    },
    [queryClient, router],
  );

  // The account under this tab changed (another tab signed in as someone else): nothing this tab holds belongs to the new member, so forget
  // it all and start over from a clean page.
  const restart = useCallback(() => {
    endSession(false);
    if (typeof window !== "undefined") window.location.reload();
  }, [endSession]);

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

  // A refresh that returned another user's token: the shared refresh cookie was switched under this tab.
  useEffect(() => {
    return onIdentityChanged(() => {
      if (statusRef.current === "signedIn") restart();
    });
  }, [restart]);

  // Sign out in this tab when another tab signs out, and start over when another tab signs in as someone else.
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const bc = new BroadcastChannel(CHANNEL);
    channel.current = bc;
    bc.onmessage = (event) => {
      if (event.data === "signed-out" && statusRef.current === "signedIn") endSession(true);
      const signedIn = typeof event.data === "string" ? /^signed-in:(.+)$/.exec(event.data) : null;
      if (!signedIn) return;
      if (statusRef.current === "signedIn" && meRef.current?.user.id !== signedIn[1]) restart();
      else if (statusRef.current === "signedOut") void load(true);
    };
    return () => {
      bc.close();
      channel.current = null;
    };
  }, [endSession, restart, load]);

  const signOut = useCallback(async () => {
    // From here on this is a deliberate sign-out, not a lost session: even if the server already ended the session
    // (the member just revoked this device) the failed calls below must not send them to sign-in with a notice.
    const wasRedirected = redirected.current;
    redirected.current = true;
    setSignedOutFrom(pathRef.current ?? "/"); // tells RequireAuth not to send the member to sign-in on the way out
    // Only the server can clear the httpOnly refresh cookie, so the member is signed out only once it has said so (204) or said the
    // session is already gone (401). Anything else, after one more try, leaves them signed in and says so: looking signed out while the
    // 30-day cookie lives would hand the next person at this computer the account.
    const ended = (await tryLogout()) || (await tryLogout());
    if (!ended) {
      redirected.current = wasRedirected;
      setSignedOutFrom(null);
      toast.error("We could not sign you out. Check your connection and try again.");
      return false;
    }
    endSession(false);
    channel.current?.postMessage("signed-out");
    router.replace("/");
    return true;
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
