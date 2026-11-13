"use client";

import { Ban, EllipsisVertical, Flag, VolumeX } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useSession } from "@/features/auth";
import { BlockDialog, useHideCreator } from "./hide-creator";
import { ReportDialog } from "./report-dialog";
import type { Reel } from "./types";

/** The "..." menu of a reel: report, mute and block (not on your own reel). */
export function ReelMenu({ reel }: { reel: Reel }) {
  const { status, me } = useSession();
  const [reporting, setReporting] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const hide = useHideCreator();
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
                  <DropdownMenuItem onSelect={() => void hide(reel.creator, "mute")}>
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
      <BlockDialog open={blocking} onOpenChange={setBlocking} handle={handle ?? ""} onConfirm={() => void hide(reel.creator, "block")} />

    </>
  );
}
