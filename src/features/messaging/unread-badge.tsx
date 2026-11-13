"use client";

import { cn } from "@/lib/utils";
import { useHiddenUnread } from "./blocks";
import { useUnreadMessages } from "./queries";

/** The count of unread messages on the Messages entry of the shell, without what blocked people sent. Nothing at zero; read out as part of the link name. */
export function UnreadBadge({ className }: { className?: string }) {
  const unread = useUnreadMessages();
  const hidden = useHiddenUnread();
  const count = Math.max((unread.data ?? 0) - hidden, 0);
  if (count <= 0) return null;
  return (
    <span className={cn("grid min-w-4 place-items-center rounded-full bg-primary px-1 text-[0.625rem] leading-4 font-bold text-primary-foreground", className)}>
      <span aria-hidden>{count > 99 ? "99+" : count}</span>
      <span className="sr-only">{count} unread</span>
    </span>
  );
}
