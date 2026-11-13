"use client";

import { useInfiniteQuery, type InfiniteData } from "@tanstack/react-query";
import { useSession } from "@/features/auth";
import { api, unwrap } from "@/lib/api";
import type { Reel, ReelPage } from "./types";

export const REEL_PAGE_SIZE = 10;

export type FeedKind = "forYou" | "following";
export type HashtagSort = "top" | "recent";

export const reelKeys = {
  feed: (kind: FeedKind) => ["reels", "feed", kind] as const,
  byHandle: (handle: string) => ["reels", "profile", handle.toLowerCase()] as const,
  saved: ["reels", "saved"] as const,
  search: (q: string) => ["reels", "search", q] as const,
  hashtag: (tag: string, sort: HashtagSort) => ["reels", "hashtag", tag, sort] as const,
};

const withCursor = (cursor: string | undefined) => ({ limit: REEL_PAGE_SIZE, ...(cursor ? { cursor } : {}) });

/**
 * The signed cursor from the API is passed back unchanged; a page is never fetched again with an old cursor.
 * Every list here is the viewer's own: the API leaves out the creators a member blocked or muted, but only when it knows who is asking. So nothing
 * is requested while the session is being restored (it would go out as a visitor's, with those creators in it), and the key says whether the list
 * was fetched for a member or for the public, so one never stands in for the other when the session changes.
 */
function useReelPages(key: readonly unknown[], load: (cursor: string | undefined) => Promise<ReelPage>, enabled = true, initial?: ReelPage) {
  const status = useSession().status;
  return useInfiniteQuery({
    queryKey: [...key, status === "signedIn" ? "member" : "public"],
    enabled: enabled && status !== "loading",
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => load(pageParam),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    ...(initial ? { initialData: { pages: [initial], pageParams: [undefined] } as InfiniteData<ReelPage, string | undefined> } : {}),
    // A list keeps its order while it is open: no refetch of every page on focus (the cursors belong to one ranking).
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export function useReelFeed(kind: FeedKind, enabled = true) {
  return useReelPages(
    reelKeys.feed(kind),
    async (cursor) => {
      const params = { params: { query: withCursor(cursor) } };
      return (kind === "forYou" ? unwrap(await api.GET("/v1/feed/for-you", params)) : unwrap(await api.GET("/v1/feed/following", params))) as ReelPage;
    },
    enabled,
  );
}

export function useProfileReels(handle: string) {
  return useReelPages(reelKeys.byHandle(handle), async (cursor) => unwrap(await api.GET("/v1/profiles/{handle}/reels", { params: { path: { handle }, query: withCursor(cursor) } })) as ReelPage);
}

export function useSavedReels(enabled = true) {
  return useReelPages(reelKeys.saved, async (cursor) => unwrap(await api.GET("/v1/me/saved-reels", { params: { query: withCursor(cursor) } })) as ReelPage, enabled);
}

export function useReelSearch(q: string) {
  const text = q.trim();
  return useReelPages(reelKeys.search(text), async (cursor) => unwrap(await api.GET("/v1/reels/search", { params: { query: { q: text, ...withCursor(cursor) } } })) as ReelPage, text.length > 0);
}

/**
 * A hashtag's reels. The server-rendered first page is the public copy: it knows nothing of who is looking, so it still holds reels of
 * creators this member blocked or muted. It is the starting point for visitors only; a signed-in member's list is fetched for them.
 */
export function useHashtagReels(tag: string, sort: HashtagSort, initial: ReelPage) {
  const member = useSession().status === "signedIn";
  return useReelPages(
    reelKeys.hashtag(tag, sort),
    async (cursor) => unwrap(await api.GET("/v1/hashtags/{tag}/reels", { params: { path: { tag }, query: { sort, ...withCursor(cursor) } } })) as ReelPage,
    true,
    member ? undefined : initial,
  );
}

/** Reels from every loaded page, in order, each once (a reel that shows up on two pages stays at its first place). */
export function flattenReels(data: { pages: ReelPage[] } | undefined): Reel[] {
  const seen = new Set<string>();
  const out: Reel[] = [];
  for (const page of data?.pages ?? []) {
    for (const reel of page.items) {
      if (seen.has(reel.id)) continue;
      seen.add(reel.id);
      out.push(reel);
    }
  }
  return out;
}
