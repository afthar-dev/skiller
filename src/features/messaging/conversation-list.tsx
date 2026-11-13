"use client";

import Link from "next/link";
import { useState } from "react";
import { Empty, ErrorState, Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { ProfileAvatar } from "@/features/profile";
import { isCreatorHidden, useAvailability } from "@/features/reels";
import { cn } from "@/lib/utils";
import { useConversations } from "./queries";
import type { Conversation } from "./types";

const dayTime = new Intl.DateTimeFormat("en", { dateStyle: "medium" });
const clock = new Intl.DateTimeFormat("en", { timeStyle: "short" });

/** Today shows the time, anything older the date. */
export function whenText(iso: string, now = new Date()): string {
  const d = new Date(iso);
  return d.toDateString() === now.toDateString() ? clock.format(d) : dayTime.format(d);
}

export const previewOf = (c: Conversation): string => {
  const m = c.lastMessage;
  if (!m) return "No messages yet";
  return m.body === null ? "Message removed" : m.body;
};

export const nameOf = (c: Conversation): string => c.counterpart?.displayName ?? "Unavailable member";

function Row({ conversation: c, active }: { conversation: Conversation; active: boolean }) {
  const unread = c.unreadCount > 0;
  return (
    <li>
      <Link
        href={`/messages/${c.id}`}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex min-h-[4.5rem] items-center gap-3 rounded-lg px-3 py-2 outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/60",
          active && "bg-accent",
        )}
      >
        <ProfileAvatar url={c.counterpart?.avatarUrl} name={nameOf(c)} handle={c.counterpart?.handle ?? c.id} className="size-11 border-0 text-sm" />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className={cn("truncate text-sm", unread ? "font-bold" : "font-medium")}>{nameOf(c)}</span>
            <time dateTime={c.lastMessageAt} className="shrink-0 text-xs text-muted-foreground">
              {whenText(c.lastMessageAt)}
            </time>
          </span>
          {c.gig && <span className="block truncate text-xs text-muted-foreground">About: {c.gig.title}</span>}
          <span className="flex items-center justify-between gap-2">
            <span className={cn("truncate text-sm", unread ? "text-foreground" : "text-muted-foreground")}>{previewOf(c)}</span>
            {unread && (
              <span className="grid min-w-5 shrink-0 place-items-center rounded-full bg-primary px-1.5 text-xs leading-5 font-bold text-primary-foreground">
                <span aria-hidden>{c.unreadCount > 99 ? "99+" : c.unreadCount}</span>
                <span className="sr-only">{c.unreadCount} unread</span>
              </span>
            )}
          </span>
        </span>
      </Link>
    </li>
  );
}

/** My conversations, newest activity first, with an Inbox / Archived switch. People I blocked this visit are not listed. */
export function ConversationList({ activeId }: { activeId?: string }) {
  const [archived, setArchived] = useState(false);
  const list = useConversations(archived);
  const availability = useAvailability();

  const tab = (isArchive: boolean, label: string) => (
    <button
      type="button"
      aria-pressed={archived === isArchive}
      onClick={() => setArchived(isArchive)}
      className={cn(
        "min-h-11 flex-1 rounded-full px-4 text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60",
        archived === isArchive ? "bg-foreground text-background" : "text-muted-foreground hover:bg-accent",
      )}
    >
      {label}
    </button>
  );

  let body;
  if (list.isPending) body = <Loading label="Loading your conversations" />;
  else if (list.isError) body = <ErrorState error={list.error} onRetry={() => void list.refetch()} />;
  else {
    const items = list.data.pages.flatMap((p) => p.items).filter((c) => !(c.counterpart && isCreatorHidden(availability, c.counterpart)));
    body =
      items.length === 0 ? (
        <Empty
          title={archived ? "No archived conversations" : "No messages yet"}
          hint={archived ? "Conversations you archive wait here until someone writes again." : "Message a seller from a gig, or a member from their profile."}
        />
      ) : (
        <ul className="flex flex-col gap-1">
          {items.map((c) => (
            <Row key={c.id} conversation={c} active={c.id === activeId} />
          ))}
        </ul>
      );
  }

  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-label="Conversations" className="flex gap-1 rounded-full bg-muted p-1">
        {tab(false, "Inbox")}
        {tab(true, "Archived")}
      </div>
      {body}
      {list.hasNextPage && (
        <Button type="button" variant="outline" className="h-11 self-center" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
          {list.isFetchingNextPage ? "Loading" : "Load more"}
        </Button>
      )}
    </div>
  );
}
