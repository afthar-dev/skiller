"use client";

import { ErrorState, Loading } from "@/components/page-states";
import { useAccountAnalytics, useReelAnalytics } from "./queries";
import type { AccountAnalytics, SingleAnalytics } from "./types";

const number = new Intl.NumberFormat("en");

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 font-display text-xl font-bold tabular-nums">{value}</dd>
    </div>
  );
}

type Data = Pick<AccountAnalytics | SingleAnalytics, "totals" | "live" | "range" | "upgradeRequired">;

function Figures({ data }: { data: Data }) {
  const { totals, live } = data;
  return (
    <>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        <Stat label="Views" value={number.format(totals.views)} />
        <Stat label="Viewers" value={number.format(totals.uniqueViewers)} />
        <Stat label="Average watched" value={`${Math.round(totals.avgWatchPct)}%`} />
        <Stat label="Course link taps" value={number.format(totals.linkClicks)} />
        <Stat label="Likes" value={number.format(live.likes)} />
        <Stat label="Comments" value={number.format(live.comments)} />
        <Stat label="Saves" value={number.format(live.saves)} />
        <Stat label="Shares" value={number.format(live.shares)} />
      </dl>
      <p className="mt-2 text-xs text-muted-foreground">
        {data.range.from} to {data.range.to} (IST days). Viewers are approximate.
        {data.upgradeRequired ? " Daily charts and top reels come with the Standard and Advanced plans." : ""}
      </p>
    </>
  );
}

/** Totals over all reels: views, viewers, watch time, course link taps, and live likes, comments, saves and shares. */
export function AccountAnalyticsPanel() {
  const analytics = useAccountAnalytics();
  return (
    <section aria-labelledby="reel-totals" className="flex flex-col gap-2">
      <h2 id="reel-totals" className="font-display text-lg font-bold">
        All reels
      </h2>
      {analytics.isPending ? <Loading label="Loading reel totals" /> : analytics.isError ? <ErrorState error={analytics.error} onRetry={() => void analytics.refetch()} /> : <Figures data={analytics.data} />}
    </section>
  );
}

/** The same figures for one reel. */
export function ReelAnalyticsPanel({ id, enabled = true }: { id: string; enabled?: boolean }) {
  const analytics = useReelAnalytics(id, enabled);
  if (analytics.isPending) return <Loading label="Loading reel analytics" />;
  if (analytics.isError) return <ErrorState error={analytics.error} onRetry={() => void analytics.refetch()} />;
  return <Figures data={analytics.data} />;
}
