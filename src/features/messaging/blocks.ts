"use client";

import { useEffect } from "react";
import { hideCreator, isCreatorHidden, useAvailability } from "@/features/reels";
import { api, unwrap } from "@/lib/api";
import { useConversations } from "./queries";

const MAX_PAGES = 20;

/**
 * Reads the people the member blocked (`GET /v1/me/blocks`, every page) into the visit's availability store, so that after a reload their
 * conversations stay out of the inbox, their threads keep the composer off and the unread badge leaves them out. Returns false when the list
 * could not be read (nothing changes then; the next start tries again).
 */
export async function seedBlockedCreators(): Promise<boolean> {
  try {
    let cursor: string | undefined;
    for (let page = 0; page < MAX_PAGES; page++) {
      const res = unwrap(await api.GET("/v1/me/blocks", { params: { query: cursor ? { cursor } : {} } }));
      for (const row of res.items) hideCreator({ id: row.id, handle: row.handle });
      if (!res.nextCursor) return true;
      cursor = res.nextCursor;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * The unread messages that came from people the member blocked, counted from the conversations loaded in this visit (the server total
 * still includes them). The inbox is loaded to the end for this, but only while someone is blocked.
 */
export function useHiddenUnread(): number {
  const availability = useAvailability();
  const anyBlocked = availability.creators.size > 0;
  const inbox = useConversations(false, anyBlocked);
  const archive = useConversations(true, false); // whatever the archive already holds
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = inbox;
  const pages = inbox.data?.pages.length ?? 0;
  useEffect(() => {
    if (anyBlocked && hasNextPage && !isFetchingNextPage && pages < MAX_PAGES) void fetchNextPage();
  }, [anyBlocked, hasNextPage, isFetchingNextPage, fetchNextPage, pages]);
  if (!anyBlocked) return 0;
  return [...(inbox.data?.pages ?? []), ...(archive.data?.pages ?? [])]
    .flatMap((p) => p.items)
    .filter((c) => c.counterpart && isCreatorHidden(availability, c.counterpart))
    .reduce((sum, c) => sum + c.unreadCount, 0);
}
