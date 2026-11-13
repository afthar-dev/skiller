"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useSession } from "@/features/auth";
import { api, unwrap } from "@/lib/api";
import type { Conversation, Message } from "./types";

export const messagingKeys = {
  all: ["messaging"] as const,
  conversations: (archived: boolean) => ["messaging", "conversations", archived] as const,
  unread: ["messaging", "unread"] as const,
  thread: (id: string) => ["messaging", "thread", id] as const,
};

/** The inbox and the unread badge follow the stream and the focus event: both re-read after this. */
export function refreshInbox(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: ["messaging", "conversations"] });
  void queryClient.invalidateQueries({ queryKey: messagingKeys.unread });
}

/** How many messages from others are unread, over all conversations. No polling: the stream and the focus event keep it fresh. */
export function useUnreadMessages() {
  const { status } = useSession();
  return useQuery({
    queryKey: messagingKeys.unread,
    queryFn: async () => unwrap(await api.GET("/v1/conversations/unread-count")).count,
    enabled: status === "signedIn",
  });
}

export function useConversations(archived: boolean, enabled = true) {
  return useInfiniteQuery({
    enabled,
    queryKey: messagingKeys.conversations(archived),
    queryFn: async ({ pageParam }) =>
      unwrap(await api.GET("/v1/conversations", { params: { query: { ...(pageParam ? { cursor: pageParam } : {}), ...(archived ? { archived: true } : {}), limit: 30 } } })),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/**
 * One conversation by id, found in the inbox or the archive (there is no read-one route). Pages are loaded until it turns up; "missing"
 * means both lists were read to the end without it.
 */
export function useConversation(id: string): { conversation: Conversation | null; state: "loading" | "found" | "missing"; error: unknown; retry: () => void } {
  const inbox = useConversations(false);
  const found = inbox.data?.pages.flatMap((p) => p.items).find((c) => c.id === id) ?? null;
  const inboxDone = inbox.isSuccess && !inbox.hasNextPage;
  const archive = useConversations(true, !found && inboxDone);
  const inArchive = archive.data?.pages.flatMap((p) => p.items).find((c) => c.id === id) ?? null;

  const wantMoreInbox = !found && inbox.hasNextPage && !inbox.isFetchingNextPage;
  const wantArchive = !found && inboxDone;
  const wantMoreArchive = wantArchive && !inArchive && archive.hasNextPage && !archive.isFetchingNextPage;
  useEffect(() => {
    if (wantMoreInbox) void inbox.fetchNextPage();
  }, [wantMoreInbox, inbox]);
  useEffect(() => {
    if (wantMoreArchive) void archive.fetchNextPage();
  }, [wantMoreArchive, archive]);

  const conversation = found ?? inArchive;
  const error = inbox.error ?? archive.error ?? null;
  if (conversation) return { conversation, state: "found", error: null, retry: () => undefined };
  const archiveDone = archive.isSuccess && !archive.hasNextPage;
  if (inboxDone && archiveDone) return { conversation: null, state: "missing", error: null, retry: () => undefined };
  return {
    conversation: null,
    state: "loading",
    error,
    retry: () => {
      void inbox.refetch();
      void archive.refetch();
    },
  };
}

export function useArchiveConversation(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (archive: boolean) => {
      const options = { params: { path: { id } } };
      if (archive) unwrap(await api.POST("/v1/conversations/{id}/archive", options));
      else unwrap(await api.POST("/v1/conversations/{id}/unarchive", options));
    },
    onSettled: () => refreshInbox(queryClient),
  });
}

export async function markConversationRead(id: string): Promise<void> {
  unwrap(await api.POST("/v1/conversations/{id}/read", { params: { path: { id } } }));
}

/** `clientMessageId`: one per user attempt, reused on a retry, so the server never stores the same send twice. */
export async function sendMessage(id: string, body: string, clientMessageId?: string): Promise<Message> {
  return unwrap(await api.POST("/v1/conversations/{id}/messages", { params: { path: { id } }, body: { body, ...(clientMessageId ? { clientMessageId } : {}) } }));
}

export async function fetchMessages(id: string, query: { cursor?: string; after?: string; limit?: number }) {
  return unwrap(await api.GET("/v1/conversations/{id}/messages", { params: { path: { id }, query } }));
}
