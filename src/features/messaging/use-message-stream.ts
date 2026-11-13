"use client";

import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useSession } from "@/features/auth";
import { env } from "@/lib/env";
import { getAccessToken, refreshSession } from "@/lib/api";
import { seedBlockedCreators } from "./blocks";
import { refreshInbox, messagingKeys } from "./queries";
import { ingest, setStreamStatus } from "./store";
import { openMessageStream } from "./stream";
import type { MessageStreamEvent } from "./types";

// One stream per tab (the API allows five per member, and opening another closes the oldest). The manager is module-level so a second
// caller, a remount or a strict-mode double effect can never open a second one.
let closeCurrent: (() => void) | null = null;

/** Opens the tab's stream unless it is already open. Events go into the message store and refresh the inbox and unread count. */
export function startMessageStream(queryClient: QueryClient, myUserId: string | null): void {
  if (closeCurrent) return;
  const onEvent = (event: MessageStreamEvent) => {
    ingest(event.conversationId, event.message);
    // The list order and last message changed for both sides; the unread badge only moves for what others sent.
    void queryClient.invalidateQueries({ queryKey: ["messaging", "conversations"] });
    if (event.message.senderId !== myUserId) void queryClient.invalidateQueries({ queryKey: messagingKeys.unread });
  };
  const mine: { close?: () => void } = {};
  mine.close = closeCurrent = openMessageStream({
    url: `${env.apiUrl}/v1/conversations/stream`,
    getToken: getAccessToken,
    refreshToken: refreshSession,
    onEvent,
    onStatus: setStreamStatus,
    // The loop ended by itself (the session is gone, or another tab took the stream): a later start may open a new one.
    onEnd: () => {
      if (closeCurrent === mine.close) closeCurrent = null;
    },
  });
}

/** Closes the tab's stream (sign-out, unmount). Safe to call when none is open. */
export function stopMessageStream(): void {
  const close = closeCurrent;
  closeCurrent = null;
  close?.();
}

/**
 * Keeps the tab's one stream open while a member is signed in, and closes it on sign-out and unmount. Coming back to the tab re-reads the
 * inbox and unread count (the stream does not run while the tab sleeps on some phones).
 */
export function useMessageStream(): void {
  const { status, me } = useSession();
  const queryClient = useQueryClient();
  const userId = me?.profile.userId ?? null;
  const signedIn = status === "signedIn";

  useEffect(() => {
    if (!signedIn) return;
    startMessageStream(queryClient, userId);
    void seedBlockedCreators(); // people I blocked before this visit stay out of the inbox, threads and badge
    return stopMessageStream;
  }, [signedIn, userId, queryClient]);

  useEffect(() => {
    if (!signedIn) return;
    const onWake = () => {
      if (document.visibilityState === "visible") refreshInbox(queryClient);
    };
    window.addEventListener("focus", onWake);
    document.addEventListener("visibilitychange", onWake);
    return () => {
      window.removeEventListener("focus", onWake);
      document.removeEventListener("visibilitychange", onWake);
    };
  }, [signedIn, queryClient]);
}

/** Mounted once in the member area: renders nothing, keeps the stream. */
export function MessagingLive(): null {
  useMessageStream();
  return null;
}
