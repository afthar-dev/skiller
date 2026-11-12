"use client";

import { Bookmark, Heart, Share2 } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { useSession } from "@/features/auth";
import { ApiError, friendlyMessage } from "@/lib/api";
import { cn } from "@/lib/utils";
import { markReelUnavailable } from "./availability";
import { shareReel, toggleEngagement, useEngagement, type EngagementKind } from "./engagement";
import type { Reel } from "./types";

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

/** Over the video (a phone) the buttons sit on dark discs; beside it (md and up) they use the page's own colours. */
const disc = "grid size-11 place-items-center rounded-full bg-black/50 text-white outline-none transition-colors hover:bg-black/65 focus-visible:ring-[3px] focus-visible:ring-white/80 md:bg-muted md:text-foreground md:hover:bg-accent md:focus-visible:ring-ring/60";
const countText = "text-xs font-semibold tabular-nums text-white [text-shadow:0_1px_2px_rgb(0_0_0/0.6)] md:text-foreground md:[text-shadow:none]";

type ActionProps = {
  label: string;
  count?: number;
  pressed?: boolean;
  onClick?: () => void;
  href?: string;
  children: ReactNode;
  active?: boolean;
};

/** One round button with its count under it. A link when it needs the visitor to sign in first. */
export function Action({ label, count, pressed, onClick, href, children, active }: ActionProps) {
  const face = cn(disc, active && "text-rose-400 md:text-rose-600");
  return (
    <div className="flex flex-col items-center gap-0.5">
      {href ? (
        <Link href={href} aria-label={label} className={face}>
          {children}
        </Link>
      ) : (
        <button type="button" aria-label={label} aria-pressed={pressed} onClick={onClick} className={face}>
          {children}
        </button>
      )}
      {count !== undefined && (
        <span aria-hidden className={countText}>
          {compact.format(count)}
        </span>
      )}
    </div>
  );
}

/** What went wrong with a tap: a reel that is gone is shown as gone; anything else is said in a message. */
export function reportFailure(reel: Pick<Reel, "id">, error: unknown): void {
  if (error instanceof ApiError && error.status === 404 && error.code !== "COMMENT_NOT_FOUND") {
    markReelUnavailable(reel.id);
    return;
  }
  toast.error(friendlyMessage(error));
}

const signInFor = (reel: Pick<Reel, "id">) => `/sign-in?next=${encodeURIComponent(`/reels/${reel.id}`)}`;

export function LikeButton({ reel }: { reel: Reel }) {
  return <ToggleButton reel={reel} kind="like" />;
}
export function SaveButton({ reel }: { reel: Reel }) {
  return <ToggleButton reel={reel} kind="save" />;
}

function ToggleButton({ reel, kind }: { reel: Reel; kind: EngagementKind }) {
  const { status } = useSession();
  const view = useEngagement(reel);
  const on = kind === "like" ? view.liked : view.saved;
  const count = kind === "like" ? view.likeCount : view.saveCount;
  const word = kind === "like" ? "Like" : "Save";
  const label = `${on ? (kind === "like" ? "Unlike" : "Remove from saved") : word}, ${count} ${kind === "like" ? "likes" : "saves"}`;
  const Icon = kind === "like" ? Heart : Bookmark;
  return (
    <Action
      label={label}
      count={count}
      pressed={on}
      active={kind === "like" && on}
      href={status === "signedOut" ? signInFor(reel) : undefined}
      onClick={() => void toggleEngagement(reel, kind).then((error) => error && reportFailure(reel, error))}
    >
      <Icon aria-hidden className={cn("size-6", on && "fill-current")} />
    </Action>
  );
}

export function ShareButton({ reel }: { reel: Reel }) {
  const view = useEngagement(reel);
  return (
    <Action
      label={`Share, ${view.shareCount} shares`}
      count={view.shareCount}
      onClick={() =>
        void shareReel(reel).then((outcome) => {
          if (outcome === "copied") toast.success("Link copied");
          else if (outcome === "failed") toast.error("Could not share or copy the link");
        })
      }
    >
      <Share2 aria-hidden className="size-6" />
    </Action>
  );
}
