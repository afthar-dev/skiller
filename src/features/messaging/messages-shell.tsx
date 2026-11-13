"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ConversationList } from "./conversation-list";

/**
 * /messages and everything under it. From 1024 px the list sits beside the open thread; on a phone one of the two fills the screen
 * (the list at /messages, the thread at /messages/<id>, the compose box at /messages/new).
 */
export function MessagesShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const index = pathname === "/messages";
  const activeId = pathname.startsWith("/messages/") && !pathname.startsWith("/messages/new") ? pathname.split("/")[2] : undefined;
  return (
    <div className="lg:grid lg:grid-cols-[18rem_1fr] lg:gap-8">
      <aside aria-label="Conversations" className={index ? "block" : "hidden lg:block"}>
        <h1 className="mb-3 font-display text-2xl font-bold">Messages</h1>
        <ConversationList activeId={activeId} />
      </aside>
      <div className={index ? "hidden lg:block" : "block"}>{children}</div>
    </div>
  );
}
