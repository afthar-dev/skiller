"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { useSession } from "@/features/auth";
import { cn } from "@/lib/utils";
import { useUnreadCount } from "./queries";

/** The bell in the shell: a link to the notifications page with the unread count on it. Nothing for a visitor who is not signed in. */
export function NotificationsBell({ className }: { className?: string }) {
  const { status } = useSession();
  const unread = useUnreadCount();
  if (status !== "signedIn") return null;
  const count = unread.data ?? 0;
  return (
    <Link
      href="/notifications"
      aria-label={count > 0 ? `Notifications, ${count} unread` : "Notifications"}
      className={cn("relative grid size-9 place-items-center rounded-md text-foreground outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/60", className)}
    >
      <Bell aria-hidden className="size-5" />
      {count > 0 && (
        <span aria-hidden className="absolute top-0.5 right-0.5 grid min-w-4 place-items-center rounded-full bg-primary px-1 text-[0.625rem] leading-4 font-bold text-primary-foreground">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}
