"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/features/studio-courses";
import { ApiError } from "@/lib/api";
import { useGigSlots } from "./gig-list";
import { gigErrorText, isModerated, moderationNote, publishReasons, statusOf } from "./helpers";
import { useDeleteGig, useGigAction } from "./queries";
import type { StudioGig } from "./types";

const link = "rounded-sm text-link underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60";

/** Put the gig live, pause it, or delete it. What the gig still lacks comes from the API when going live is refused. */
export function PublishTab({ gig }: { gig: StudioGig }) {
  const router = useRouter();
  const activate = useGigAction(gig.id, "activate");
  const pause = useGigAction(gig.id, "pause");
  const remove = useDeleteGig(gig.id);
  const slots = useGigSlots();
  const status = statusOf(gig.status);
  const moderated = isModerated(gig);
  const canGoLive = gig.status === "DRAFT" || gig.status === "PAUSED";
  const reasons = activate.isError ? publishReasons(activate.error) : null;
  const slotsFull = canGoLive && Boolean(slots?.full);
  const needsPlan = (e: unknown) => e instanceof ApiError && e.code === "ENTITLEMENT_LIMIT_REACHED";

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <p>
        Status: <strong>{status.label}</strong>
      </p>

      {moderated && (
        <p role="note" className="rounded-md border border-error/40 p-3 text-sm">
          {moderationNote(gig.status)}
        </p>
      )}

      {canGoLive && (
        <>
          {slots && (
            <div className="rounded-md border border-border p-3 text-sm">
              <p>
                Active gigs on your plan: <strong>{slots.used}</strong> of <strong>{slots.limit}</strong>
              </p>
              {slots.full && (
                <p role="alert" className="mt-1 text-error">
                  Your plan has no free slot, so this gig cannot go live yet. Pause another gig or{" "}
                  <Link href="/settings/plan" className={link}>
                    see plans
                  </Link>
                  .
                </p>
              )}
            </div>
          )}
          <div className="flex flex-col items-start gap-3">
            <Button type="button" disabled={activate.isPending || slotsFull} onClick={() => activate.mutate()}>
              {activate.isPending ? "Putting it live" : gig.status === "PAUSED" ? "Resume gig" : "Put gig live"}
            </Button>
            <p className="text-sm text-muted-foreground">A gig needs a description, a Basic package and a cover picture. It is public the moment it is live.</p>
          </div>
          {reasons && (
            <div role="alert" className="rounded-md border border-error/40 p-3 text-sm">
              <p className="font-medium text-error">This gig is not ready yet. Fix these, then try again:</p>
              <ul className="mt-2 flex flex-col gap-1">
                {reasons.map((r) => (
                  <li key={`${r.code}-${r.message}`} className="flex gap-2">
                    <span aria-hidden>[ ]</span>
                    <span>{r.message}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {activate.isError && !reasons && (
            <p role="alert" className="text-sm text-error">
              {gigErrorText(activate.error)}{" "}
              {needsPlan(activate.error) && (
                <Link href="/settings/plan" className={link}>
                  See plans
                </Link>
              )}
            </p>
          )}
        </>
      )}

      {gig.status === "ACTIVE" && (
        <div className="flex flex-col items-start gap-3">
          <p>
            This gig is live.{" "}
            <Link href={`/gigs/${gig.slug}`} className={link}>
              View the gig page
            </Link>
          </p>
          <Button type="button" variant="outline" disabled={pause.isPending} onClick={() => pause.mutate()}>
            {pause.isPending ? "Pausing" : "Pause gig"}
          </Button>
          <p className="text-sm text-muted-foreground">Pausing takes it off every public page and frees its plan slot. You can resume it later.</p>
          {pause.isError && (
            <p role="alert" className="text-sm text-error">
              {gigErrorText(pause.error)}
            </p>
          )}
        </div>
      )}

      <div className="flex flex-col items-start gap-2 border-t border-border pt-5">
        <h2 className="font-display text-lg font-bold">Delete</h2>
        <ConfirmButton
          label="Delete gig"
          name={gig.title}
          question="Delete this gig? It disappears everywhere and cannot be brought back."
          confirmLabel="Delete gig"
          pending={remove.isPending}
          onConfirm={() => remove.mutate(undefined, { onSuccess: () => router.push("/studio/gigs") })}
        />
        {remove.isError && (
          <p role="alert" className="text-sm text-error">
            {gigErrorText(remove.error)}
          </p>
        )}
      </div>
    </div>
  );
}
