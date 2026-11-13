"use client";

import Link from "next/link";
import { useState } from "react";
import { Empty, ErrorState, Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { usePlan } from "@/features/studio-courses";
import { formatPaise } from "@/lib/money/format";
import { CreateGigDialog } from "./create-gig-dialog";
import { isModerated, moderationNote } from "./helpers";
import { useStudioGigs } from "./queries";
import { StatusChip } from "./status-chip";
import type { StudioGig } from "./types";

export function GigRow({ gig }: { gig: StudioGig }) {
  const from = gig.packages[0]?.pricePaise;
  return (
    <li className="rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link href={`/studio/gigs/${gig.id}`} className="rounded-sm font-display text-lg font-bold break-words underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/60">
            {gig.title}
          </Link>
          <p className="mt-1 text-sm text-muted-foreground">{from ? `From ${formatPaise(from)}` : "No packages"}</p>
        </div>
        <StatusChip status={gig.status} />
      </div>
      {isModerated(gig) && <p className="mt-3 rounded-md border border-error/40 p-3 text-sm">{moderationNote(gig.status)}</p>}
    </li>
  );
}

/** How many active gigs the plan allows, as "2 of 5". Null while unknown or when the plan has no cap. */
export function useGigSlots() {
  const plan = usePlan();
  const usage = plan.data?.usage?.max_active_gigs;
  if (!usage || usage.limit === null || usage.used === null) return null;
  return { used: usage.used, limit: usage.limit, full: usage.used >= usage.limit };
}

/** Studio gigs: every gig with its state, the plan slots used, and the way to start a new one. */
export function GigList() {
  const gigs = useStudioGigs();
  const slots = useGigSlots();
  const [creating, setCreating] = useState(false);
  const items = gigs.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Your gigs</h1>
          {slots && (
            <p className="text-sm text-muted-foreground">
              {slots.used} of {slots.limit} active gigs on your plan
            </p>
          )}
        </div>
        <Button type="button" className="h-11 md:h-9" onClick={() => setCreating(true)}>
          Create gig
        </Button>
      </div>

      {gigs.isPending ? (
        <Loading label="Loading your gigs" />
      ) : gigs.isError ? (
        <ErrorState error={gigs.error} onRetry={() => void gigs.refetch()} />
      ) : items.length === 0 ? (
        <Empty title="No gigs yet" hint="Create a draft, add packages and a picture, then put it live." action={<Button onClick={() => setCreating(true)}>Create your first gig</Button>} />
      ) : (
        <>
          <ul className="flex flex-col gap-3">
            {items.map((gig) => (
              <GigRow key={gig.id} gig={gig} />
            ))}
          </ul>
          {gigs.hasNextPage && (
            <Button type="button" variant="outline" className="self-center" disabled={gigs.isFetchingNextPage} onClick={() => void gigs.fetchNextPage()}>
              {gigs.isFetchingNextPage ? "Loading" : "Load more"}
            </Button>
          )}
        </>
      )}

      <CreateGigDialog open={creating} onOpenChange={setCreating} />
    </div>
  );
}

/** The Studio home block: the first few gigs and a way to the rest. */
export function GigsSummary() {
  const gigs = useStudioGigs();
  const items = (gigs.data?.pages.flatMap((p) => p.items) ?? []).slice(0, 3);
  return (
    <section aria-labelledby="home-gigs-heading" className="flex flex-col gap-3 border-t border-border pt-6">
      <div className="flex items-center justify-between gap-3">
        <h2 id="home-gigs-heading" className="font-display text-xl font-bold">
          Your gigs
        </h2>
        <Link href="/studio/gigs" className="rounded-sm text-sm underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60">
          All gigs
        </Link>
      </div>
      {gigs.isPending ? (
        <Loading label="Loading your gigs" />
      ) : gigs.isError ? (
        <ErrorState error={gigs.error} onRetry={() => void gigs.refetch()} />
      ) : items.length === 0 ? (
        <Empty
          title="No gigs yet"
          hint="Offer your skills as a gig and let buyers message you."
          action={
            <Button asChild variant="outline">
              <Link href="/studio/gigs">Create a gig</Link>
            </Button>
          }
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((gig) => (
            <GigRow key={gig.id} gig={gig} />
          ))}
        </ul>
      )}
    </section>
  );
}
