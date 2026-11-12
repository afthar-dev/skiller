"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Ban, EllipsisVertical, Flag, VolumeX } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useSession } from "@/features/auth";
import { api, friendlyMessage, unwrap } from "@/lib/api";
import { hideCreator, showCreator } from "./availability";
import { ReportDialog } from "./report-dialog";
import type { Reel } from "./types";

/** The member's block and mute lists (Settings > Privacy) read these keys; they are refreshed after a change here. */
const RELATION_KEYS = { block: ["settings", "blocks"], mute: ["settings", "mutes"] } as const;

type Kind = "block" | "mute";

/**
 * Blocks or mutes the creator. Their reels and comments leave every screen at once; if the request fails they come back and the member is
 * told. Block asks first (it also ends follows and stops comments both ways); mute does not (it only quiets the feed, and Settings undoes it).
 */
function useHideCreator(reel: Reel) {
  const queryClient = useQueryClient();
  return async (kind: Kind): Promise<boolean> => {
    const { creator } = reel;
    if (!creator.handle) return false;
    hideCreator(creator);
    try {
      const options = { params: { path: { handle: creator.handle } } };
      if (kind === "block") unwrap(await api.PUT("/v1/blocks/{handle}", options));
      else unwrap(await api.PUT("/v1/mutes/{handle}", options));
      void queryClient.invalidateQueries({ queryKey: RELATION_KEYS[kind] });
      toast.success(kind === "block" ? `Blocked @${creator.handle}` : `Muted @${creator.handle}`);
      return true;
    } catch (error) {
      showCreator(creator);
      toast.error(friendlyMessage(error));
      return false;
    }
  };
}

/** The "..." menu of a reel: report, mute and block (not on your own reel). */
export function ReelMenu({ reel }: { reel: Reel }) {
  const { status, me } = useSession();
  const [reporting, setReporting] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const hide = useHideCreator(reel);
  const own = !!me && me.profile.userId === reel.creator.id;
  const handle = reel.creator.handle;
  if (own) return null;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="More about this reel"
          className="grid size-11 place-items-center rounded-full bg-black/50 text-white outline-none hover:bg-black/65 focus-visible:ring-[3px] focus-visible:ring-white/80 md:bg-muted md:text-foreground md:hover:bg-accent md:focus-visible:ring-ring/60"
        >
          <EllipsisVertical aria-hidden className="size-6" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" side="left" className="min-w-52">
          {status === "signedIn" ? (
            <>
              <DropdownMenuItem onSelect={() => setReporting(true)}>
                <Flag aria-hidden /> Report reel
              </DropdownMenuItem>
              {handle && (
                <>
                  <DropdownMenuItem onSelect={() => void hide("mute")}>
                    <VolumeX aria-hidden /> Mute @{handle}
                  </DropdownMenuItem>
                  <DropdownMenuItem variant="destructive" onSelect={() => setBlocking(true)}>
                    <Ban aria-hidden /> Block @{handle}
                  </DropdownMenuItem>
                </>
              )}
            </>
          ) : (
            <DropdownMenuItem asChild>
              <Link href={`/sign-in?next=${encodeURIComponent(`/reels/${reel.id}`)}`}>Sign in to report or block</Link>
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {reporting && <ReportDialog open onOpenChange={setReporting} target={{ type: "REEL", id: reel.id }} subject="this reel" />}
      <Dialog open={blocking} onOpenChange={setBlocking}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Block @{handle}?</DialogTitle>
            <DialogDescription>
              Neither of you will see the other&apos;s reels or comments. Any follow between you ends, and they cannot follow or comment on you. You can undo this in Settings.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setBlocking(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                setBlocking(false);
                void hide("block");
              }}
            >
              Block
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
