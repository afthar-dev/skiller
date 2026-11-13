"use client";

import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef } from "react";
import { useSession } from "@/features/auth";
import { fetchMessages, messagingKeys, refreshInbox, sendMessage } from "./queries";
import { addMessages, catchUpFrom, hasWatermark, markCaughtUp, useStreamStatus, useThread } from "./store";
import type { Message } from "./types";

export const POLL_MS = 10_000;
/** While the stream is live the open thread still asks `?after=` this often: a push the server dropped is repaired without a reconnect. */
export const LIVE_CATCH_UP_MS = 60_000;
const CATCH_UP_PAGE = 100;
const FIRST_PAGE = 30;

/**
 * One thread: its first page and earlier pages from the API, plus everything that arrives by stream, polling and send, merged by id.
 * Whenever the stream is not live (connecting, down or stopped) the open thread asks `?after=` every 10 s; while it is live, once a minute; and
 * when the stream comes back or the tab wakes, once more.
 */
export function useMessages(conversationId: string) {
  const queryClient = useQueryClient();
  const { me } = useSession();
  const myId = me?.profile.userId ?? null;
  const streamStatus = useStreamStatus();
  const messages = useThread(conversationId);

  const pages = useInfiniteQuery({
    queryKey: messagingKeys.thread(conversationId),
    queryFn: async ({ pageParam }) => {
      const page = await fetchMessages(conversationId, { ...(pageParam ? { cursor: pageParam } : {}), limit: FIRST_PAGE });
      // The first page reaches the newest message, so with nothing known yet the thread is gap-free up to it. (A thread already known
      // keeps its older watermark: the first page may not reach back that far, and the catch-up fills the rest.)
      if (!pageParam && !hasWatermark(conversationId)) markCaughtUp(conversationId, page.items.reduce<string | null>((best, m) => (best === null || m.id > best ? m.id : best), null));
      return page;
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    // The store, not this cache, is the truth after the first read: a refetch would only repeat what the stream already delivered.
    staleTime: Infinity,
  });

  useEffect(() => {
    if (pages.data) addMessages(conversationId, pages.data.pages.flatMap((p) => p.items));
  }, [pages.data, conversationId]);

  // Everything after the thread's watermark, oldest first, until the API has no more. A call made while one is running asks for another
  // run right after it (the running one may have read the server before the news that prompted this call); all callers wait for the last.
  const catching = useRef<Promise<void> | null>(null);
  const again = useRef(false);
  const catchUp = useCallback((): Promise<void> => {
    if (catching.current) {
      again.current = true;
      return catching.current;
    }
    const once = async () => {
      try {
        let after = catchUpFrom(conversationId);
        for (;;) {
          if (!after) return;
          const page = await fetchMessages(conversationId, { after, limit: CATCH_UP_PAGE });
          addMessages(conversationId, page.items);
          if (page.items.some((m) => m.senderId !== myId)) refreshInbox(queryClient);
          // Caught up to what the server returned, not to what the stream put in the store meanwhile (that may sit beyond a gap).
          after = page.items.reduce((best, m) => (m.id > best ? m.id : best), after);
          markCaughtUp(conversationId, after);
          if (page.items.length < CATCH_UP_PAGE) return;
        }
      } catch {
        // The next poll, focus or reconnect tries again.
      }
    };
    const run = (async () => {
      do {
        again.current = false;
        await once();
      } while (again.current);
    })().finally(() => {
      catching.current = null;
    });
    catching.current = run;
    return run;
  }, [conversationId, myId, queryClient]);

  const loaded = pages.isSuccess;

  // Stream not live: ask now and every 10 s. Live: every minute, to repair what a dropped push left out.
  useEffect(() => {
    if (!loaded) return;
    const live = streamStatus === "live";
    if (!live) void catchUp();
    const timer = setInterval(() => void catchUp(), live ? LIVE_CATCH_UP_MS : POLL_MS);
    return () => clearInterval(timer);
  }, [loaded, streamStatus, catchUp]);

  // Stream back after a gap, or the thread opened with older messages in the store: fetch what was missed.
  const lastStatus = useRef(streamStatus);
  useEffect(() => {
    const was = lastStatus.current;
    lastStatus.current = streamStatus;
    if (loaded && streamStatus === "live" && was !== "live") void catchUp();
  }, [loaded, streamStatus, catchUp]);
  useEffect(() => {
    if (loaded) void catchUp();
  }, [loaded, catchUp]);

  useEffect(() => {
    if (!loaded) return;
    const onWake = () => {
      if (document.visibilityState === "visible") void catchUp();
    };
    window.addEventListener("focus", onWake);
    document.addEventListener("visibilitychange", onWake);
    return () => {
      window.removeEventListener("focus", onWake);
      document.removeEventListener("visibilitychange", onWake);
    };
  }, [loaded, catchUp]);

  const sending = useRef(false);

  /**
   * Sends text; throws when it failed (the text stays the caller's). A second call while one is running does nothing. `clientMessageId` is the
   * caller's id for this attempt: a retry of a send that did reach the server passes the same one and gets the first message back.
   */
  const send = useCallback(
    async (text: string, clientMessageId?: string): Promise<Message | null> => {
      if (sending.current) return null;
      sending.current = true;
      try {
        const message = await sendMessage(conversationId, text, clientMessageId);
        addMessages(conversationId, [message]);
        refreshInbox(queryClient);
        return message;
      } finally {
        sending.current = false;
      }
    },
    [conversationId, queryClient],
  );

  return {
    messages,
    isPending: pages.isPending,
    isError: pages.isError,
    error: pages.error,
    refetch: () => void pages.refetch(),
    hasEarlier: pages.hasNextPage,
    loadingEarlier: pages.isFetchingNextPage,
    loadEarlier: () => void pages.fetchNextPage(),
    live: streamStatus === "live",
    send,
  };
}
