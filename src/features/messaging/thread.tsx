"use client";

import { Archive, ArchiveRestore, Ban, ChevronLeft, EllipsisVertical, Flag } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Empty, ErrorState, Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useSession } from "@/features/auth";
import { ProfileAvatar } from "@/features/profile";
import { BlockDialog, ReportDialog, isCreatorHidden, useAvailability, useHideCreator } from "@/features/reels";
import { friendlyMessage } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Composer } from "./composer";
import { nameOf, whenText } from "./conversation-list";
import { markConversationRead, refreshInbox, useArchiveConversation, useConversation } from "./queries";
import { useStreamStatus } from "./store";
import { useMessages } from "./use-messages";
import type { Conversation, Message } from "./types";
import { useQueryClient } from "@tanstack/react-query";

function Bubble({ message, mine, onReport }: { message: Message; mine: boolean; onReport: () => void }) {
  const removed = message.body === null;
  return (
    <li className={cn("flex flex-col gap-0.5", mine ? "items-end" : "items-start")}>
      <div
        className={cn(
          "max-w-[85%] rounded-2xl px-3.5 py-2 text-sm break-words whitespace-pre-wrap",
          mine ? "rounded-br-sm bg-primary text-primary-foreground" : "rounded-bl-sm bg-muted text-foreground",
          removed && "italic opacity-80",
        )}
      >
        {removed ? "Message removed" : message.body}
      </div>
      <p className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
        <time dateTime={message.createdAt}>{whenText(message.createdAt)}</time>
        {!mine && !removed && (
          <button
            type="button"
            onClick={onReport}
            aria-label="Report this message"
            className="inline-flex min-h-6 items-center gap-1 rounded-sm underline-offset-2 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/60"
          >
            <Flag aria-hidden className="size-3" /> Report
          </button>
        )}
      </p>
    </li>
  );
}

/** True while the tab is on screen. */
function usePageVisible(): boolean {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const update = () => setVisible(document.visibilityState === "visible");
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  return visible;
}

function ThreadView({ conversation }: { conversation: Conversation }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { me } = useSession();
  const myId = me?.profile.userId ?? null;
  const thread = useMessages(conversation.id);
  const availability = useAvailability();
  const hide = useHideCreator();
  const archive = useArchiveConversation(conversation.id);
  const [reporting, setReporting] = useState<string | null>(null);
  const [blocking, setBlocking] = useState(false);
  const counterpart = conversation.counterpart;
  const blocked = counterpart ? isCreatorHidden(availability, counterpart) : false;

  // What the blocked person wrote stays out of sight.
  const visible = useMemo(() => thread.messages.filter((m) => !(blocked && counterpart && m.senderId === counterpart.id)), [thread.messages, blocked, counterpart]);
  const latestFromThem = [...visible].reverse().find((m) => m.senderId !== myId && m.body !== null) ?? null;

  // Screen readers hear a message only when it is new: arrivals at the end from the other person, never a batch of older ones or my own.
  const streamStatus = useStreamStatus();
  const newest = visible[visible.length - 1]?.id ?? null;
  const lastNewest = useRef<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  useEffect(() => {
    if (thread.isPending) return;
    const previous = lastNewest.current;
    lastNewest.current = newest;
    if (previous === null || newest === null || newest <= previous) return;
    const incoming = visible.filter((m) => m.id > previous && m.senderId !== myId);
    if (incoming.length > 0) setAnnouncement(`New message from ${nameOf(conversation)}${incoming.length > 1 ? ` (${incoming.length} new)` : ""}`);
  }, [newest, thread.isPending, visible, myId, conversation]);

  // Viewing marks it read: once for each newest message from them that was on screen while the tab was visible (the call is harmless to repeat).
  const newestIncoming = [...visible].reverse().find((m) => m.senderId !== myId && m.status === "VISIBLE")?.id ?? null;
  const pageVisible = usePageVisible();
  const marked = useRef<string | null>(null);
  useEffect(() => {
    if (!pageVisible || newestIncoming === null || marked.current === newestIncoming) return;
    marked.current = newestIncoming;
    void markConversationRead(conversation.id)
      .then(() => refreshInbox(queryClient))
      .catch(() => {
        marked.current = null;
      });
  }, [pageVisible, newestIncoming, conversation.id, queryClient]);

  // Stay at the newest message: when the thread opens, when I send, and when one arrives while I am reading near the bottom.
  const end = useRef<HTMLDivElement>(null);
  const seen = useRef(0);
  useEffect(() => {
    const last = visible[visible.length - 1];
    const grew = visible.length > seen.current;
    const near = document.documentElement.scrollHeight - window.scrollY - window.innerHeight < 400;
    if (grew && (seen.current === 0 || last?.senderId === myId || near)) end.current?.scrollIntoView?.({ block: "end" });
    seen.current = visible.length;
  }, [visible, myId]);

  async function toggleArchive() {
    try {
      await archive.mutateAsync(!conversation.archived);
      toast.success(conversation.archived ? "Moved back to your inbox" : "Archived");
      if (!conversation.archived) router.push("/messages");
    } catch (e) {
      toast.error(friendlyMessage(e));
    }
  }

  async function block() {
    if (!counterpart) return;
    if (await hide(counterpart, "block")) {
      refreshInbox(queryClient);
      router.push("/messages");
    }
  }

  return (
    <section aria-label={`Conversation with ${nameOf(conversation)}`} className="flex min-h-[calc(100dvh-13rem)] flex-col lg:min-h-[calc(100dvh-8rem)]">
      <header className="flex items-center gap-3 border-b border-border pb-3">
        <Link href="/messages" aria-label="Back to messages" className="grid size-11 shrink-0 place-items-center rounded-md outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/60 lg:hidden">
          <ChevronLeft aria-hidden />
        </Link>
        <ProfileAvatar url={counterpart?.avatarUrl} name={nameOf(conversation)} handle={counterpart?.handle ?? conversation.id} className="size-10 border-0 text-sm" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-display text-base font-bold">
            {counterpart ? (
              <Link href={`/u/${counterpart.handle}`} className="rounded-sm outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/60">
                {counterpart.displayName}
              </Link>
            ) : (
              nameOf(conversation)
            )}
          </h2>
          {conversation.gig && (
            <p className="truncate text-xs text-muted-foreground">
              About{" "}
              <Link href={`/gigs/${conversation.gig.slug}`} className="underline underline-offset-2">
                {conversation.gig.title}
              </Link>
            </p>
          )}
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger aria-label="More about this conversation" className="grid size-11 shrink-0 place-items-center rounded-md outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/60">
            <EllipsisVertical aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-56">
            <DropdownMenuItem onSelect={() => void toggleArchive()}>
              {conversation.archived ? <ArchiveRestore aria-hidden /> : <Archive aria-hidden />} {conversation.archived ? "Move to inbox" : "Archive"}
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!latestFromThem} onSelect={() => latestFromThem && setReporting(latestFromThem.id)}>
              <Flag aria-hidden /> Report conversation
            </DropdownMenuItem>
            {counterpart && (
              <DropdownMenuItem variant="destructive" onSelect={() => setBlocking(true)}>
                <Ban aria-hidden /> Block @{counterpart.handle}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      {conversation.paymentNotice && (
        <p role="note" className="mt-3 rounded-md border border-border bg-muted px-3 py-2 text-sm text-muted-foreground">
          {conversation.paymentNotice}
        </p>
      )}

      <span data-testid="new-message-announcement" aria-live="polite" className="sr-only">
        {announcement}
      </span>
      {(streamStatus === "down" || streamStatus === "stopped") && (
        <p className="mt-3 rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">Live updates off. New messages appear within a few seconds.</p>
      )}

      <div className="flex-1 py-4">
        {thread.isPending ? (
          <Loading label="Loading messages" />
        ) : thread.isError && visible.length === 0 ? (
          <ErrorState error={thread.error} onRetry={thread.refetch} />
        ) : (
          <>
            {thread.hasEarlier && (
              <div className="mb-3 flex justify-center">
                <Button type="button" variant="outline" size="sm" className="h-11" disabled={thread.loadingEarlier} onClick={thread.loadEarlier}>
                  {thread.loadingEarlier ? "Loading" : "Load earlier messages"}
                </Button>
              </div>
            )}
            {visible.length === 0 ? (
              <Empty title="No messages yet" hint="Say hello below." />
            ) : (
              <ol role="log" aria-label="Messages" aria-live="off" className="flex flex-col gap-3">
                {visible.map((m) => (
                  <Bubble key={m.id} message={m} mine={m.senderId === myId} onReport={() => setReporting(m.id)} />
                ))}
              </ol>
            )}
            <div ref={end} />
          </>
        )}
      </div>

      <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] -mx-4 border-t border-border bg-background px-4 pt-3 pb-3 lg:bottom-0 lg:mx-0 lg:px-0">
        <Composer
          onSend={(text, clientMessageId) => thread.send(text, clientMessageId)}
          disabledText={blocked ? `You blocked @${counterpart?.handle}. Unblock in Settings to write to them again.` : null}
        />
      </div>

      {reporting && <ReportDialog open onOpenChange={(open) => !open && setReporting(null)} target={{ type: "GIG_MESSAGE", id: reporting }} subject="this message" />}
      <BlockDialog open={blocking} onOpenChange={setBlocking} handle={counterpart?.handle ?? ""} onConfirm={() => void block()} />
    </section>
  );
}

/** One conversation: header, the thread (live), and the box to write in. */
export function Thread({ conversationId }: { conversationId: string }) {
  const found = useConversation(conversationId);
  if (found.state === "loading") {
    return found.error ? <ErrorState error={found.error} onRetry={found.retry} /> : <Loading label="Opening the conversation" />;
  }
  if (found.state === "missing" || !found.conversation) {
    return (
      <Empty
        title="We could not find this conversation"
        hint="It may be someone else's, or it no longer exists."
        action={
          <Button asChild variant="outline" className="h-11">
            <Link href="/messages">Back to messages</Link>
          </Button>
        }
      />
    );
  }
  return <ThreadView key={found.conversation.id} conversation={found.conversation} />;
}
