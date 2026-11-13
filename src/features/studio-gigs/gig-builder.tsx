"use client";

import Link from "next/link";
import { Empty, ErrorState, Loading } from "@/components/page-states";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { DetailsTab } from "./details-tab";
import { FaqsTab } from "./faqs-tab";
import { GalleryTab } from "./gallery-tab";
import { isModerated, moderationNote } from "./helpers";
import { PackagesTab } from "./packages-tab";
import { PublishTab } from "./publish-tab";
import { useStudioGig } from "./queries";
import { StatusChip } from "./status-chip";

const TABS = [
  { value: "details", label: "Details" },
  { value: "packages", label: "Packages" },
  { value: "gallery", label: "Gallery" },
  { value: "faqs", label: "FAQs" },
  { value: "publish", label: "Publish" },
] as const;

const focusRing = "outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60";

/**
 * Create and edit one gig on one page. Every tab stays mounted (hidden when it is not the one shown), so a half-edited package or
 * question survives a look at another tab. The gig shown is the API's: a moderator's hide or removal shows up here as read-only.
 */
export function GigBuilder({ gigId }: { gigId: string }) {
  const result = useStudioGig(gigId);
  if (result.isPending) return <Loading label="Loading the gig" />;
  if (result.isError) return <ErrorState error={result.error} onRetry={() => void result.refetch()} />;
  if (!result.data) return <Empty title="Gig not found" />;
  const gig = result.data;
  const locked = isModerated(gig);
  const note = moderationNote(gig.status);
  // A tab that holds a draft starts again when the saved copy it was made from changes (another tab saved, or a reload after a conflict).
  const packagesKey = JSON.stringify(gig.packages);
  const faqsKey = JSON.stringify(gig.faqs);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-2">
        <Link href="/studio/gigs" className={cn("w-fit rounded-sm text-sm text-muted-foreground underline-offset-4 hover:underline", focusRing)}>
          All gigs
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-2xl font-bold break-words">{gig.title}</h1>
          <StatusChip status={gig.status} />
        </div>
      </header>

      {note && (
        <div role="status" className="rounded-lg border border-error/40 p-4 text-sm">
          <p className="font-medium">{gig.status === "HIDDEN" ? "Hidden by moderation" : "Removed by moderation"}</p>
          <p className="mt-1">{note}</p>
        </div>
      )}

      <Tabs defaultValue="details" className="gap-4">
        <TabsList variant="line" aria-label="Gig sections" className="-mx-1 w-full justify-start overflow-x-auto px-1">
          {TABS.map((tab) => (
            <TabsTrigger key={tab.value} value={tab.value} className="min-h-11 flex-none px-4">
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="details" forceMount className="data-[state=inactive]:hidden">
          <DetailsTab gig={gig} locked={locked} />
        </TabsContent>
        <TabsContent value="packages" forceMount className="data-[state=inactive]:hidden">
          <PackagesTab key={packagesKey} gig={gig} locked={locked} />
        </TabsContent>
        <TabsContent value="gallery" forceMount className="data-[state=inactive]:hidden">
          <GalleryTab gig={gig} locked={locked} />
        </TabsContent>
        <TabsContent value="faqs" forceMount className="data-[state=inactive]:hidden">
          <FaqsTab key={faqsKey} gig={gig} locked={locked} />
        </TabsContent>
        <TabsContent value="publish" forceMount className="data-[state=inactive]:hidden">
          <PublishTab gig={gig} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
