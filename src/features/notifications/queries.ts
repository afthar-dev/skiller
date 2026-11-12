"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { useSession } from "@/features/auth";
import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api";

export type AppNotification = components["schemas"]["Notification"];
export type NotificationPage = { items: AppNotification[]; nextCursor: string | null };
type Cache = InfiniteData<NotificationPage, string | undefined>;

export const POLL_MS = 60_000;

export const notificationKeys = {
  unread: ["notifications", "unread"] as const,
  list: ["notifications", "list"] as const,
};

/** How many notifications are unread. Asked again every minute, and when the member comes back to the tab. */
export function useUnreadCount() {
  const { status } = useSession();
  return useQuery({
    queryKey: notificationKeys.unread,
    enabled: status === "signedIn",
    queryFn: async () => unwrap(await api.GET("/v1/notifications/unread-count")).count,
    refetchInterval: POLL_MS,
    refetchOnWindowFocus: true,
    staleTime: 0,
  });
}

export function useNotifications() {
  return useInfiniteQuery({
    queryKey: notificationKeys.list,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => unwrap(await api.GET("/v1/notifications", { params: { query: { limit: 20, ...(pageParam ? { cursor: pageParam } : {}) } } })) as NotificationPage,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    staleTime: 0,
  });
}

/** Marks one read. The dot goes and the bell count drops at once; both come back if the request fails. */
export function useMarkRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => unwrap(await api.POST("/v1/notifications/{id}/read", { params: { path: { id } } })),
    onMutate: async (id) => {
      await Promise.all([queryClient.cancelQueries({ queryKey: notificationKeys.list }), queryClient.cancelQueries({ queryKey: notificationKeys.unread })]);
      const list = queryClient.getQueryData<Cache>(notificationKeys.list);
      const count = queryClient.getQueryData<number>(notificationKeys.unread);
      const wasUnread = list?.pages.some((p) => p.items.some((n) => n.id === id && n.readAt === null)) ?? false;
      const now = new Date().toISOString();
      if (list) queryClient.setQueryData<Cache>(notificationKeys.list, { ...list, pages: list.pages.map((p) => ({ ...p, items: p.items.map((n) => (n.id === id && n.readAt === null ? { ...n, readAt: now } : n)) })) });
      if (wasUnread && count !== undefined) queryClient.setQueryData<number>(notificationKeys.unread, Math.max(0, count - 1));
      return { list, count };
    },
    onError: (_e, _id, context) => {
      if (context?.list) queryClient.setQueryData(notificationKeys.list, context.list);
      if (context?.count !== undefined) queryClient.setQueryData(notificationKeys.unread, context.count);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: notificationKeys.unread }),
  });
}

export function useMarkAllRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => unwrap(await api.POST("/v1/notifications/read-all")),
    onMutate: async () => {
      await Promise.all([queryClient.cancelQueries({ queryKey: notificationKeys.list }), queryClient.cancelQueries({ queryKey: notificationKeys.unread })]);
      const list = queryClient.getQueryData<Cache>(notificationKeys.list);
      const count = queryClient.getQueryData<number>(notificationKeys.unread);
      const now = new Date().toISOString();
      if (list) queryClient.setQueryData<Cache>(notificationKeys.list, { ...list, pages: list.pages.map((p) => ({ ...p, items: p.items.map((n) => (n.readAt === null ? { ...n, readAt: now } : n)) })) });
      queryClient.setQueryData<number>(notificationKeys.unread, 0);
      return { list, count };
    },
    onError: (_e, _v, context) => {
      if (context?.list) queryClient.setQueryData(notificationKeys.list, context.list);
      if (context?.count !== undefined) queryClient.setQueryData(notificationKeys.unread, context.count);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: notificationKeys.unread }),
  });
}
