"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { useSession } from "@/features/auth";
import { api, ApiError, unwrap } from "@/lib/api";
import { isSettling } from "./status";
import type { AccountAnalytics, LinkChoice, ReelLink, SingleAnalytics, StudioReel } from "./types";

export const POLL_SETTLING_MS = 5_000;

export const studioReelKeys = {
  mine: (userId: string) => ["studio", "reels", "mine", userId] as const,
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
 * My reels in every state but deleted, newest first, from the studio list. While any of them is still processing the list is asked again
 * every few seconds, so a reel turns Published by itself.
 */
export function useMyReels(): MyReels {
  const { me } = useSession();
  const userId = me?.profile.userId;
  const mine = useInfiniteQuery({
    queryKey: studioReelKeys.mine(userId ?? ""),
    enabled: !!userId,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => unwrap(await api.GET("/v1/studio/reels", { params: { query: { limit: 20, ...(pageParam ? { cursor: pageParam } : {}) } } })) as { items: StudioReel[]; nextCursor: string | null },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    refetchInterval: (query) => (query.state.data?.pages.some((page) => page.items.some(isSettling)) ? POLL_SETTLING_MS : false),
    staleTime: 15_000,
  });
  const reels = useMemo(() => {
    const byId = new Map<string, StudioReel>();
    for (const page of mine.data?.pages ?? []) for (const r of page.items) if (!byId.has(r.id)) byId.set(r.id, r);
    return [...byId.values()];
  }, [mine.data]);

  return {
    reels,
    isPending: mine.isPending && reels.length === 0,
    error: mine.error,
    hasMore: !!mine.hasNextPage,
    loadingMore: mine.isFetchingNextPage,
    loadMore: () => void mine.fetchNextPage(),
    refetch: () => void mine.refetch(),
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
  return useMutation({
    mutationFn: async (body: NewReel) => unwrap(await api.POST("/v1/reels", { body })) as StudioReel,
    onSuccess: (reel) => {
      queryClient.setQueryData(studioReelKeys.one(reel.id), reel);
      void queryClient.invalidateQueries({ queryKey: ["studio", "reels", "mine"] });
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
      void queryClient.invalidateQueries({ queryKey: ["studio", "reels", "mine"] });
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
      void queryClient.invalidateQueries({ queryKey: ["studio", "reels", "mine"] });
    },
  });
}

export function useDeleteReel(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      unwrap(await api.DELETE("/v1/reels/{id}", pathOf(id)));
    },
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: studioReelKeys.one(id) });
      void queryClient.invalidateQueries({ queryKey: ["studio", "reels", "mine"] });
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
