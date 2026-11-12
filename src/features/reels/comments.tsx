"use client";

import { Flag, MessageCircle, Pencil, Reply, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState, useSyncExternalStore, type FormEvent } from "react";
import { Empty, ErrorState, Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth";
import { ProfileAvatar } from "@/features/profile";
import { ApiError, friendlyMessage } from "@/lib/api";
import { Action, reportFailure } from "./actions";
import { isCreatorHidden, useAvailability } from "./availability";
import { PlainText } from "./caption";
import { useComments, useDeleteComment, useEditComment, usePostComment, useReplies } from "./comment-queries";
import { useEngagement } from "./engagement";
import { ReportDialog } from "./report-dialog";
import type { Reel, ReelComment } from "./types";

export const COMMENT_MAX = 1000;

const WIDE = "(min-width: 768px)";
const subscribeWide = (l: () => void) => {
  if (typeof window === "undefined" || !window.matchMedia) return () => undefined;
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", l);
  return () => query.removeEventListener("change", l);
};
/** True from 768 px: the comments are a side panel there and a bottom sheet on a phone. */
function useWide(): boolean {
  return useSyncExternalStore(
    subscribeWide,
    () => typeof window !== "undefined" && !!window.matchMedia && window.matchMedia(WIDE).matches,
    () => false,
  );
}

const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto", style: "short" });
export function timeAgo(iso: string, now = Date.now()): string {
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000);
  if (Number.isNaN(seconds)) return "";
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [
    ["year", 31_536_000],
    ["month", 2_592_000],
    ["day", 86_400],
    ["hour", 3_600],
    ["minute", 60],
  ];
  for (const [unit, size] of steps) if (Math.abs(seconds) >= size) return rtf.format(Math.round(seconds / size), unit);
  return "just now";
}

const linkButton = "inline-flex min-h-8 items-center gap-1 rounded-sm px-1 text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/60";

/** A small "are you sure" in place, for deleting a comment. */
function ConfirmDelete({ name, pending, onConfirm }: { name: string; pending: boolean; onConfirm: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" className={linkButton} aria-label={`Delete ${name}`} onClick={() => setAsking(true)}>
        <Trash2 aria-hidden className="size-3.5" /> Delete
      </button>
    );
  }
  return (
    <span role="group" aria-label={`Delete ${name}`} className="flex flex-wrap items-center gap-2 text-xs">
      Delete this comment?
      <Button type="button" size="sm" variant="destructive" disabled={pending} onClick={onConfirm}>
        Yes, delete
      </Button>
      <Button type="button" size="sm" variant="outline" onClick={() => setAsking(false)}>
        Keep
      </Button>
    </span>
  );
}

/** The box for a new comment or reply. 1000 characters, plain text. */
function Composer({ reel, parentId, initial = "", onDone, label, autoFocus }: { reel: Reel; parentId?: string; initial?: string; onDone?: () => void; label: string; autoFocus?: boolean }) {
  const [text, setText] = useState(initial);
  const post = usePostComment(reel);
  const body = text.trim();

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!body || post.isPending) return;
    post.mutate(
      { body, parentId },
      {
        onSuccess: () => {
          setText("");
          onDone?.();
        },
        onError: (error) => {
          if (error instanceof ApiError && error.code === "REEL_NOT_FOUND") reportFailure(reel, error);
        },
      },
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <label className="sr-only" htmlFor={`composer-${parentId ?? "top"}-${reel.id}`}>
        {label}
      </label>
      <Textarea
        id={`composer-${parentId ?? "top"}-${reel.id}`}
        value={text}
        maxLength={COMMENT_MAX}
        rows={2}
        autoFocus={autoFocus}
        placeholder={label}
        onChange={(e) => setText(e.target.value)}
        className="min-h-16"
      />
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground tabular-nums" aria-hidden>
          {text.length}/{COMMENT_MAX}
        </span>
        <div className="flex gap-2">
          {onDone && (
            <Button type="button" variant="ghost" size="sm" onClick={onDone}>
              Cancel
            </Button>
          )}
          <Button type="submit" size="sm" disabled={!body || post.isPending}>
            {post.isPending ? "Posting" : parentId ? "Reply" : "Post"}
          </Button>
        </div>
      </div>
      {post.isError && (
        <p role="alert" className="text-sm text-error">
          {friendlyMessage(post.error)}
        </p>
      )}
    </form>
  );
}

function CommentView({ reel, comment, onReply }: { reel: Reel; comment: ReelComment; onReply: (comment: ReelComment) => void }) {
  const { status, me } = useSession();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(comment.body);
  const [reporting, setReporting] = useState(false);
  const edit = useEditComment(reel.id);
  const remove = useDeleteComment(reel);
  const deleted = comment.status === "DELETED";
  const mine = !!comment.mine;
  const ownsReel = !!me && me.profile.userId === reel.creator.id;
  const signedIn = status === "signedIn";
  const author = comment.author;
  const name = author ? `@${author.handle}` : "a member";

  return (
    <div className="flex gap-3">
      {author ? <ProfileAvatar url={author.avatar?.["64"] ?? author.avatar?.["128"] ?? Object.values(author.avatar ?? {})[0]} name={author.displayName} handle={author.handle} className="size-8 text-xs" /> : <span aria-hidden className="size-8 shrink-0 rounded-full bg-muted" />}
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
          {author ? (
            <Link href={`/u/${author.handle}`} className="rounded-sm font-semibold outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/60">
              {name}
            </Link>
          ) : (
            <span className="font-semibold">{name}</span>
          )}
          <span className="text-xs text-muted-foreground">
            {timeAgo(comment.createdAt)}
            {comment.editedAt && !deleted ? " · edited" : ""}
          </span>
        </p>
        {deleted ? (
          <p className="text-sm text-muted-foreground italic">[deleted]</p>
        ) : editing ? (
          <form
            className="mt-1 flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const body = draft.trim();
              if (!body || edit.isPending) return;
              edit.mutate({ comment, body }, { onSuccess: () => setEditing(false) });
            }}
          >
            <label className="sr-only" htmlFor={`edit-${comment.id}`}>
              Edit your comment
            </label>
            <Textarea id={`edit-${comment.id}`} value={draft} maxLength={COMMENT_MAX} onChange={(e) => setDraft(e.target.value)} className="min-h-16" autoFocus />
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={!draft.trim() || edit.isPending}>
                {edit.isPending ? "Saving" : "Save"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setEditing(false);
                  setDraft(comment.body);
                }}
              >
                Cancel
              </Button>
            </div>
            {edit.isError && (
              <p role="alert" className="text-sm text-error">
                {friendlyMessage(edit.error)}
              </p>
            )}
          </form>
        ) : (
          <PlainText text={comment.body} className="text-sm" />
        )}
        {!deleted && !editing && (
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2">
            {signedIn && reel.commentsEnabled && (
              <button type="button" className={linkButton} onClick={() => onReply(comment)} aria-label={`Reply to ${name}`}>
                <Reply aria-hidden className="size-3.5" /> Reply
              </button>
            )}
            {mine && (
              <button
                type="button"
                className={linkButton}
                aria-label="Edit comment"
                onClick={() => {
                  setDraft(comment.body);
                  setEditing(true);
                }}
              >
                <Pencil aria-hidden className="size-3.5" /> Edit
              </button>
            )}
            {(mine || ownsReel) && <ConfirmDelete name={mine ? "your comment" : `comment by ${name}`} pending={remove.isPending} onConfirm={() => remove.mutate(comment)} />}
            {signedIn && !mine && (
              <button type="button" className={linkButton} aria-label={`Report comment by ${name}`} onClick={() => setReporting(true)}>
                <Flag aria-hidden className="size-3.5" /> Report
              </button>
            )}
          </div>
        )}
        {remove.isError && (
          <p role="alert" className="text-sm text-error">
            {friendlyMessage(remove.error)}
          </p>
        )}
      </div>
      {reporting && <ReportDialog open onOpenChange={setReporting} target={{ type: "REEL_COMMENT", id: comment.id }} subject="this comment" />}
    </div>
  );
}

function Replies({ reel, parent, onReply }: { reel: Reel; parent: ReelComment; onReply: (comment: ReelComment) => void }) {
  const replies = useReplies(reel.id, parent.id, true);
  const availability = useAvailability();
  if (replies.isPending) return <Loading label="Loading replies" />;
  if (replies.isError) return <ErrorState error={replies.error} onRetry={() => void replies.refetch()} />;
  const items = replies.data.pages.flatMap((p) => p.items).filter((c) => !(c.author && isCreatorHidden(availability, c.author)));
  return (
    <div className="mt-3 flex flex-col gap-3 border-l border-border pl-3">
      {items.map((c) => (
        <CommentView key={c.id} reel={reel} comment={c} onReply={onReply} />
      ))}
      {replies.hasNextPage && (
        <Button type="button" variant="ghost" size="sm" className="self-start" disabled={replies.isFetchingNextPage} onClick={() => void replies.fetchNextPage()}>
          {replies.isFetchingNextPage ? "Loading" : "More replies"}
        </Button>
      )}
    </div>
  );
}

function Thread({ reel, comment }: { reel: Reel; comment: ReelComment }) {
  const [open, setOpen] = useState(false);
  const [replyTo, setReplyTo] = useState<ReelComment | null>(null);
  const hasReplies = comment.replyCount > 0;
  return (
    <li className="py-3">
      <CommentView
        reel={reel}
        comment={comment}
        onReply={(target) => {
          setReplyTo(target);
          setOpen(true);
        }}
      />
      {hasReplies && (
        <div className="mt-1 ml-11">
          <button type="button" className={linkButton} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            {open ? "Hide replies" : `View ${comment.replyCount} ${comment.replyCount === 1 ? "reply" : "replies"}`}
          </button>
        </div>
      )}
      {(open || replyTo) && (
        <div className="ml-11">
          {open && hasReplies && <Replies reel={reel} parent={comment} onReply={(target) => setReplyTo(target)} />}
          {replyTo && (
            <div className="mt-3">
              <Composer
                reel={reel}
                parentId={comment.id}
                initial={replyTo.author && replyTo.id !== comment.id ? `@${replyTo.author.handle} ` : ""}
                label={`Reply to ${replyTo.author ? `@${replyTo.author.handle}` : "this comment"}`}
                autoFocus
                onDone={() => {
                  setReplyTo(null);
                  setOpen(true);
                }}
              />
            </div>
          )}
        </div>
      )}
    </li>
  );
}

/** The comments of a reel: composer on top, then the newest first, replies one level deep. */
export function CommentsBody({ reel }: { reel: Reel }) {
  const { status } = useSession();
  const availability = useAvailability();
  const enabled = reel.commentsEnabled;
  const list = useComments(reel.id, enabled);

  if (!enabled) {
    return <Empty title="Comments are off" hint="The creator turned comments off for this reel." />;
  }
  const items = (list.data?.pages.flatMap((p) => p.items) ?? []).filter((c) => !(c.author && isCreatorHidden(availability, c.author)));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-4">
        {list.isPending ? (
          <Loading label="Loading comments" />
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        ) : items.length === 0 && !list.hasNextPage ? (
          <Empty title="No comments yet" hint={status === "signedIn" ? "Be the first to comment." : "Sign in to be the first to comment."} />
        ) : (
          <>
            <ul className="divide-y divide-border">
              {items.map((c) => (
                <Thread key={c.id} reel={reel} comment={c} />
              ))}
            </ul>
            {list.hasNextPage && (
              <div className="flex justify-center py-3">
                <Button type="button" variant="outline" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
                  {list.isFetchingNextPage ? "Loading" : "More comments"}
                </Button>
              </div>
            )}
          </>
        )}
      </div>
      <div className="border-t border-border p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {status === "signedIn" ? (
          <Composer reel={reel} label="Add a comment" />
        ) : (
          <Button asChild variant="outline" className="w-full">
            <Link href={`/sign-in?next=${encodeURIComponent(`/reels/${reel.id}`)}`}>Sign in to comment</Link>
          </Button>
        )}
      </div>
    </div>
  );
}

/** The comments in a bottom sheet on a phone and a side panel from 768 px. */
export function CommentsSheet({ reel, open, onOpenChange }: { reel: Reel; open: boolean; onOpenChange: (open: boolean) => void }) {
  const wide = useWide();
  const { commentCount } = useEngagement(reel);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side={wide ? "right" : "bottom"} className={wide ? "w-full gap-0 sm:max-w-md" : "h-[75dvh] gap-0 rounded-t-2xl"}>
        <SheetHeader className="border-b border-border">
          <SheetTitle>Comments{commentCount > 0 ? ` (${commentCount})` : ""}</SheetTitle>
          <SheetDescription className="sr-only">Comments on this reel</SheetDescription>
        </SheetHeader>
        {open && <CommentsBody reel={reel} />}
      </SheetContent>
    </Sheet>
  );
}

/** The comment button with its count; opens the sheet. */
export function CommentsButton({ reel }: { reel: Reel }) {
  const [open, setOpen] = useState(false);
  const { commentCount } = useEngagement(reel);
  return (
    <>
      <Action label={`Comments, ${commentCount}`} count={reel.commentsEnabled ? commentCount : undefined} onClick={() => setOpen(true)}>
        <MessageCircle aria-hidden className="size-6" />
      </Action>
      <CommentsSheet reel={reel} open={open} onOpenChange={setOpen} />
    </>
  );
}
