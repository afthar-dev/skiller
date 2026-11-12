"use client";

import { Film } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Empty, ErrorState, Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { friendlyMessage } from "@/lib/api";
import { AccountAnalyticsPanel, ReelAnalyticsPanel } from "./analytics";
import { useMyReels, usePublishReel } from "./queries";
import { canPublish, statusOf } from "./status";
import { ReelStatusChip } from "./status-chip";
import type { StudioReel } from "./types";

const number = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

function PublishNow({ reel }: { reel: StudioReel }) {
  const publish = usePublishReel(reel.id);
  return (
    <div className="flex flex-col items-start gap-1">
      <Button type="button" size="sm" disabled={publish.isPending} onClick={() => publish.mutate()}>
        {publish.isPending ? "Publishing" : "Publish now"}
      </Button>
      {publish.isError && (
        <p role="alert" className="text-sm text-error">
          {friendlyMessage(publish.error)}
        </p>
      )}
    </div>
  );
}

function Row({ reel }: { reel: StudioReel }) {
  const [showAnalytics, setShowAnalytics] = useState(false);
  const status = statusOf(reel);
  const title = reel.caption.trim().split("\n")[0] || "No caption";
  return (
    <li className="rounded-xl border border-border bg-card p-4">
      <div className="flex gap-3">
        <div className="grid h-24 w-14 shrink-0 place-items-center overflow-hidden rounded-md bg-muted text-muted-foreground">
          {reel.media?.poster ? (
            // A plain img: the API serves the poster from the media host.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={reel.media.poster} alt="" className="size-full object-cover" />
          ) : (
            <Film aria-hidden className="size-5" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <Link href={`/studio/reels/${reel.id}`} className="rounded-sm font-semibold break-words underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/60">
              {title}
            </Link>
            <ReelStatusChip reel={reel} />
          </div>
          {status.detail && <p className="mt-1 text-sm text-muted-foreground">{status.detail}</p>}
          {reel.status === "PUBLISHED" && (
            <p className="mt-1 text-sm text-muted-foreground tabular-nums">
              {number.format(reel.counts.views)} views · {number.format(reel.counts.likes)} likes · {number.format(reel.counts.comments)} comments · {number.format(reel.counts.saves)} saves · {number.format(reel.counts.shares)} shares
            </p>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {canPublish(reel) && <PublishNow reel={reel} />}
            <Button asChild variant="outline" size="sm">
              <Link href={`/studio/reels/${reel.id}`}>Edit</Link>
            </Button>
            {reel.status === "PUBLISHED" && (
              <Button type="button" variant="ghost" size="sm" aria-expanded={showAnalytics} onClick={() => setShowAnalytics((v) => !v)}>
                {showAnalytics ? "Hide analytics" : "Analytics"}
              </Button>
            )}
          </div>
        </div>
      </div>
      {showAnalytics && (
        <div className="mt-4 border-t border-border pt-4">
          <ReelAnalyticsPanel id={reel.id} />
        </div>
      )}
    </li>
  );
}

/** Studio > Reels: totals, then every reel with its state (processing, published, held by the daily limit, failed). */
export function ReelList() {
  const mine = useMyReels();
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-bold">Your reels</h1>
        <Button asChild className="h-11 md:h-9">
          <Link href="/studio/reels/new">New reel</Link>
        </Button>
      </div>
      <AccountAnalyticsPanel />
      <section aria-labelledby="reel-list" className="flex flex-col gap-3">
        <h2 id="reel-list" className="font-display text-lg font-bold">
          Reels
        </h2>
        {mine.isPending ? (
          <Loading label="Loading your reels" />
        ) : mine.error && mine.reels.length === 0 ? (
          <ErrorState error={mine.error} onRetry={mine.refetch} />
        ) : mine.reels.length === 0 ? (
          <Empty
            title="No reels yet"
            hint="Post a short vertical video, add a caption and link it to a course."
            action={
              <Button asChild>
                <Link href="/studio/reels/new">Post your first reel</Link>
              </Button>
            }
          />
        ) : (
          <>
            <ul className="flex flex-col gap-3">
              {mine.reels.map((reel) => (
                <Row key={reel.id} reel={reel} />
              ))}
            </ul>
            {mine.hasMore && (
              <Button type="button" variant="outline" className="h-11 self-center" disabled={mine.loadingMore} onClick={mine.loadMore}>
                {mine.loadingMore ? "Loading" : "Load more"}
              </Button>
            )}
          </>
        )}
      </section>
    </div>
  );
}
