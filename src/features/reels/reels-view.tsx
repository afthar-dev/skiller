"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";
import { ReelFeed } from "./feed";
import type { FeedKind } from "./queries";
import type { Reel } from "./types";

const TABS: { kind: FeedKind; label: string; href: string }[] = [
  { kind: "forYou", label: "For you", href: "/reels" },
  { kind: "following", label: "Following", href: "/reels?tab=following" },
];

/** The reels screen: the For you / Following switch over the feed. The feed fills the space the page gives it. */
export function ReelsView({ kind, first }: { kind: FeedKind; first?: Reel }) {
  return (
    <>
      <nav aria-label="Reel feeds" className="flex h-11 shrink-0 items-center justify-center gap-1 bg-black px-3 text-white md:bg-background md:text-foreground">
        {TABS.map((tab) => {
          const current = tab.kind === kind;
          return (
            <Link
              key={tab.kind}
              href={tab.href}
              replace
              aria-current={current ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center rounded-full px-4 text-sm font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60",
                current ? "bg-white text-black md:bg-foreground md:text-background" : "text-white/80 hover:text-white md:text-muted-foreground md:hover:text-foreground",
              )}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>
      <div className="relative min-h-0 flex-1">
        {/* Keyed by the feed, so switching tabs starts that feed's own list. */}
        <ReelFeed key={kind} kind={kind} first={first} />
      </div>
    </>
  );
}
