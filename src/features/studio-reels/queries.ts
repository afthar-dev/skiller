"use client";

import { useInfiniteQuery, useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { useSession } from "@/features/auth";
import { api, ApiError, unwrap } from "@/lib/api";
import { addPendingReel, removePendingReel, usePendingReelIds } from "./pending";
import { isSettling } from "./status";
import type { AccountAnalytics, LinkChoice, ReelLink, SingleAnalytics, StudioReel } from "./types";

export const POLL_SETTLING_MS = 5_000;

export const studioReelKeys = {
  published: (handle: string) => ["studio", "reels", "published", handle.toLowerCase()] as const,
  one: (id: string) => ["studio", "reels", "one", id] as const,
  analytics: ["studio", "reels", "analytics"] as const,
  reelAnalytics: (id: string) => ["studio", "reels", "analytics", id] as const,
  links: ["studio", "reels", "link-choices"] as const,
};

const pathOf = (id: string) => ({ params: { path: { id } } });

/** One of my reels in any state but deleted. Asked again every few seconds while the video is processing, so it turns Published by itself. */
export function useStudioReel(id: string) {
  return useQuery({
    queryKey: studioReelKeys.one(id),
    queryFn: async () => unwrap(await api.GET("/v1/reels/{id}", pathOf(id))) as StudioReel,
    refetchInterval: (query) => (query.state.data && isSettling(query.state.data) ? POLL_SETTLING_MS : false),
    staleTime: 0,
  });
}

export type MyReels = {
  reels: StudioReel[];
  isPending: boolean;
  error: unknown;
  hasMore: boolean;
  loadingMore: boolean;
  loadMore: () => void;
  refetch: () => void;
};

/**
 * My reels, newest first: the published ones from my profile list, plus the ones this browser posted that are not live yet (processing,
 * held by the daily limit, failed), each followed by its id. A posted reel that has gone live shows once, from either source.
 */
export function useMyReels(): MyReels {
  const { me } = useSession();
  const handle = me?.profile.handle ?? "";
  const userId = me?.profile.userId;
  const published = useInfiniteQuery({
    queryKey: studioReelKeys.published(handle),
    enabled: !!handle,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => unwrap(await api.GET("/v1/profiles/{handle}/reels", { params: { path: { handle }, query: { limit: 20, ...(pageParam ? { cursor: pageParam } : {}) } } })) as { items: StudioReel[]; nextCursor: string | null },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    staleTime: 15_000,
  });
  const pendingIds = usePendingReelIds(userId);
  const pending = useQueries({
    queries: pendingIds.map((id) => ({
      queryKey: studioReelKeys.one(id),
      queryFn: async () => unwrap(await api.GET("/v1/reels/{id}", pathOf(id))) as StudioReel,
      refetchInterval: (query: { state: { data?: StudioReel } }) => (query.state.data && isSettling(query.state.data) ? POLL_SETTLING_MS : false),
      retry: false,
      staleTime: 0,
    })),
  });

  // A reel that is gone (deleted, or not mine any more) stops being followed.
  const gone = pending.map((q, i) => (q.error instanceof ApiError && q.error.status === 404 ? pendingIds[i] : null)).filter((x): x is string => !!x);
  const goneKey = gone.join(",");
  useEffect(() => {
    if (userId) goneKey.split(",").filter(Boolean).forEach((id) => removePendingReel(userId, id));
  }, [goneKey, userId]);

  const reels = useMemo(() => {
    const byId = new Map<string, StudioReel>();
    for (const q of pending) if (q.data && q.data.status !== "DELETED") byId.set(q.data.id, q.data);
    for (const page of published.data?.pages ?? []) for (const r of page.items) if (!byId.has(r.id)) byId.set(r.id, r);
    return [...byId.values()].sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
  }, [pending, published.data]);

  return {
    reels,
    isPending: published.isPending && reels.length === 0,
    error: published.error,
    hasMore: !!published.hasNextPage,
    loadingMore: published.isFetchingNextPage,
    loadMore: () => void published.fetchNextPage(),
    refetch: () => void published.refetch(),
  };
}

/** Totals over the account's reels. */
export function useAccountAnalytics() {
  return useQuery({
    queryKey: studioReelKeys.analytics,
    queryFn: async () => unwrap(await api.GET("/v1/studio/reels/analytics", { params: { query: {} } })) as AccountAnalytics,
    staleTime: 60_000,
  });
}

export function useReelAnalytics(id: string, enabled = true) {
  return useQuery({
    queryKey: studioReelKeys.reelAnalytics(id),
    enabled,
    queryFn: async () => unwrap(await api.GET("/v1/studio/reels/{id}/analytics", { params: { path: { id }, query: {} } })) as SingleAnalytics,
    staleTime: 60_000,
  });
}

export type NewReel = { mediaAssetId: string; caption: string; commentsEnabled: boolean } & Partial<{ linkedCourseId: string; linkedGigId: string }>;

/** Posts a reel from a finished (or still processing) upload. The reel is followed in the Studio from then on. */
export function useCreateReel() {
  const queryClient = useQueryClient();
  const { me } = useSession();
  return useMutation({
    mutationFn: async (body: NewReel) => unwrap(await api.POST("/v1/reels", { body })) as StudioReel,
    onSuccess: (reel) => {
      if (me) addPendingReel(me.profile.userId, reel.id);
      queryClient.setQueryData(studioReelKeys.one(reel.id), reel);
      void queryClient.invalidateQueries({ queryKey: ["studio", "reels", "published"] });
    },
  });
}

export type ReelEdit = { caption?: string; commentsEnabled?: boolean } & Partial<ReelLink>;

export function useUpdateReel(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: ReelEdit) => unwrap(await api.PATCH("/v1/reels/{id}", { ...pathOf(id), body })) as StudioReel,
    onSuccess: (reel) => {
      queryClient.setQueryData(studioReelKeys.one(id), reel);
      void queryClient.invalidateQueries({ queryKey: ["studio", "reels", "published"] });
    },
  });
}

/** Asks for the reel to go live. A 403 ENTITLEMENT_LIMIT_REACHED means today is still full. */
export function usePublishReel(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => unwrap(await api.POST("/v1/reels/{id}/publish", pathOf(id))) as StudioReel,
    onSuccess: (reel) => {
      queryClient.setQueryData(studioReelKeys.one(id), reel);
      void queryClient.invalidateQueries({ queryKey: ["studio", "reels", "published"] });
    },
  });
}

export function useDeleteReel(id: string) {
  const queryClient = useQueryClient();
  const { me } = useSession();
  return useMutation({
    mutationFn: async () => {
      unwrap(await api.DELETE("/v1/reels/{id}", pathOf(id)));
    },
    onSuccess: () => {
      if (me) removePendingReel(me.profile.userId, id);
      queryClient.removeQueries({ queryKey: studioReelKeys.one(id) });
      void queryClient.invalidateQueries({ queryKey: ["studio", "reels", "published"] });
      void queryClient.invalidateQueries({ queryKey: studioReelKeys.analytics });
    },
  });
}

type StudioGigRow = { id: string; title: string; status: string };

/**
 * What a reel can link to: my published courses and my live (active) gigs, nothing else. A draft, a course in review, an archived
 * course, or a paused gig is not offered; the API would refuse them too.
 */
export function useLinkChoices() {
  const { me } = useSession();
  const userId = me?.profile.userId;
  return useQuery({
    queryKey: studioReelKeys.links,
    enabled: !!userId,
    staleTime: 60_000,
    queryFn: async (): Promise<LinkChoice[]> => {
      const courses: LinkChoice[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < 10; page++) {
        const data = unwrap(await api.GET("/v1/studio/courses", { params: { query: { limit: 100, ...(cursor ? { cursor } : {}) } } }));
        for (const c of data.items) if (c.status === "PUBLISHED" && c.ownerType === "USER" && c.ownerId === userId) courses.push({ kind: "course", id: c.id, title: c.title });
        cursor = data.nextCursor ?? undefined;
        if (!cursor) break;
      }
      const gigs: LinkChoice[] = [];
      cursor = undefined;
      try {
        for (let page = 0; page < 10; page++) {
          const data = unwrap(await api.GET("/v1/studio/gigs", { params: { query: { limit: 100, ...(cursor ? { cursor } : {}) } } })) as unknown as { items: StudioGigRow[]; nextCursor: string | null };
          for (const g of data.items) if (g.status === "ACTIVE") gigs.push({ kind: "gig", id: g.id, title: g.title });
          cursor = data.nextCursor ?? undefined;
          if (!cursor) break;
        }
      } catch (error) {
        // A creator who cannot sell gigs has none to link; the courses are still offered.
        if (!(error instanceof ApiError && (error.status === 403 || error.status === 404))) throw error;
      }
      return [...courses, ...gigs];
    },
  });
}
