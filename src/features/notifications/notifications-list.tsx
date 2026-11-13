"use client";

import Link from "next/link";
import { Empty, ErrorState, Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useMarkAllRead, useMarkRead, useNotifications, useUnreadCount, type AppNotification } from "./queries";

const when = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

/** Only a path inside the app is a link; anything else the API sends is shown as text. */
export const internalPath = (link: string | null): string | null => (link && /^\/(?!\/)/.test(link) ? link : null);

function Row({ item }: { item: AppNotification }) {
  const markRead = useMarkRead();
  const unread = item.readAt === null;
  const href = internalPath(item.link);
  const open = () => {
    if (unread) markRead.mutate(item.id);
  };
  return (
    <li className={cn("flex items-start gap-3 p-4", unread && "bg-accent/40")}>
      <span aria-hidden className={cn("mt-1.5 size-2.5 shrink-0 rounded-full", unread ? "bg-primary" : "bg-transparent")} />
      <div className="min-w-0 flex-1">
        <h3 className="text-sm font-semibold break-words">
          {unread && <span className="sr-only">Unread: </span>}
          {href ? (
            <Link href={href} onClick={open} className="rounded-sm outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/60">
              {item.title}
            </Link>
          ) : (
            item.title
          )}
        </h3>
        {item.body && <p className="mt-0.5 text-sm break-words whitespace-pre-line text-muted-foreground">{item.body}</p>}
        <p className="mt-1 text-xs text-muted-foreground">
          <time dateTime={item.createdAt}>{when.format(new Date(item.createdAt))}</time>
        </p>
      </div>
      {unread && (
        <Button type="button" variant="outline" size="sm" className="shrink-0" aria-label={`Mark as read: ${item.title}`} disabled={markRead.isPending} onClick={open}>
          Mark read
        </Button>
      )}
    </li>
  );
}

/** Every notification, newest first, with a button to mark one or all as read. */
export function NotificationsList() {
  const list = useNotifications();
  const unread = useUnreadCount();
  const readAll = useMarkAllRead();

  if (list.isPending) return <Loading label="Loading notifications" />;
  if (list.isError) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;
  const items = list.data.pages.flatMap((p) => p.items);
  const hasUnread = items.some((n) => n.readAt === null) || (unread.data ?? 0) > 0;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {(unread.data ?? 0) > 0 ? `${unread.data} unread` : "You are up to date"}
        </p>
        <Button type="button" variant="outline" disabled={!hasUnread || readAll.isPending} onClick={() => readAll.mutate()}>
          Mark all read
        </Button>
      </div>
      {items.length === 0 ? (
        <div className="rounded-xl border border-border">
          <Empty title="No notifications yet" hint="Messages, likes, comments and updates about your reels, courses and gigs show up here." />
        </div>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
          {items.map((n) => (
            <Row key={n.id} item={n} />
          ))}
        </ul>
      )}
      {list.hasNextPage && (
        <Button type="button" variant="outline" className="h-11 self-center" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
          {list.isFetchingNextPage ? "Loading" : "Load more"}
        </Button>
      )}
    </div>
  );
}
