"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { Empty, ErrorState, Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { api, unwrap } from "@/lib/api";
import { GigGrid } from "./gig-list";
import { PAGE_SIZE } from "./page-size";
import type { GigCard, GigPage } from "./types";

/** Gigs from every page, each once (a gig that moved between pages while the list was open is not repeated). */
export function flattenGigs(pages: GigPage[] | undefined): GigCard[] {
  const seen = new Set<string>();
  return (pages ?? []).flatMap((p) => p.items).filter((g) => (seen.has(g.id) ? false : (seen.add(g.id), true)));
}

export function useProfileGigs(handle: string) {
  return useInfiniteQuery({
    queryKey: ["gigs", "profile", handle.toLowerCase()],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) =>
      unwrap(await api.GET("/v1/profiles/{handle}/gigs", { params: { path: { handle }, query: { limit: PAGE_SIZE, ...(pageParam ? { cursor: pageParam } : {}) } } })) as GigPage,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
}

/** The Gigs tab of a profile: a seller's live gigs, newest first. */
export function ProfileGigs({ handle }: { handle: string }) {
  const list = useProfileGigs(handle);
  if (list.isPending) return <Loading label="Loading gigs" />;
  if (list.isError) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;
  const gigs = flattenGigs(list.data.pages);
  if (gigs.length === 0 && !list.hasNextPage) return <Empty title="No gigs yet" hint="Gigs this creator puts live show up here." />;
  return (
    <div>
      <GigGrid gigs={gigs} />
      {list.hasNextPage && (
        <div className="mt-6 flex justify-center">
          <Button type="button" variant="outline" className="h-11" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
            {list.isFetchingNextPage ? "Loading" : "Load more"}
          </Button>
        </div>
      )}
    </div>
  );
}
