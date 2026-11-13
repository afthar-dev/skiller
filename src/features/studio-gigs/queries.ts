"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { api, unwrap } from "@/lib/api";
import { isStateError } from "./helpers";
import type { CreateGigBody, GigPatch, StudioGig } from "./types";

export const gigKeys = {
  list: ["studio", "gigs"] as const,
  gig: (id: string) => ["studio", "gig", id] as const,
};

const params = (id: string) => ({ params: { path: { id } } });

export function useStudioGigs() {
  return useInfiniteQuery({
    queryKey: gigKeys.list,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => unwrap(await api.GET("/v1/studio/gigs", { params: { query: pageParam ? { cursor: pageParam } : {} } })),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useStudioGig(id: string) {
  return useQuery({ queryKey: gigKeys.gig(id), queryFn: async () => unwrap(await api.GET("/v1/studio/gigs/{id}", params(id))) as StudioGig });
}

/** Every gig call returns the gig; the cached copy and the list follow it. */
function remember(queryClient: QueryClient, gig: StudioGig) {
  queryClient.setQueryData(gigKeys.gig(gig.id), gig);
  void queryClient.invalidateQueries({ queryKey: gigKeys.list });
  void queryClient.invalidateQueries({ queryKey: ["subscription", "me"] });
}

/** The gig is not in a state this action fits (a moderator acted, or another tab did): read it again so the screen shows what is true. */
function reloadIfStale(queryClient: QueryClient, id: string, error: unknown) {
  if (isStateError(error)) {
    void queryClient.invalidateQueries({ queryKey: gigKeys.gig(id) });
    void queryClient.invalidateQueries({ queryKey: gigKeys.list });
  }
}

export function useCreateGig() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: CreateGigBody) => unwrap(await api.POST("/v1/studio/gigs", { body })) as StudioGig,
    onSuccess: (gig) => remember(queryClient, gig),
  });
}

export function useUpdateGig(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: GigPatch) => unwrap(await api.PATCH("/v1/studio/gigs/{id}", { ...params(id), body })) as StudioGig,
    onSuccess: (gig) => remember(queryClient, gig),
    onError: (error) => reloadIfStale(queryClient, id, error),
  });
}

export type GigAction = "activate" | "pause";

export function useGigAction(id: string, action: GigAction) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const path = `/v1/studio/gigs/{id}/${action}` as const;
      return unwrap(await api.POST(path, params(id))) as StudioGig;
    },
    onSuccess: (gig) => remember(queryClient, gig),
    onError: (error) => reloadIfStale(queryClient, id, error),
  });
}

export function useDeleteGig(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => unwrap(await api.DELETE("/v1/studio/gigs/{id}", params(id))),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: gigKeys.gig(id) });
      void queryClient.invalidateQueries({ queryKey: gigKeys.list });
      void queryClient.invalidateQueries({ queryKey: ["subscription", "me"] });
    },
    onError: (error) => reloadIfStale(queryClient, id, error),
  });
}
