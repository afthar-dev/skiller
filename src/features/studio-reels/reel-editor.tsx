"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ErrorState, Loading, NoAccess } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, friendlyMessage } from "@/lib/api";
import { ReelAnalyticsPanel } from "./analytics";
import { LinkPicker, linkIds, linkValueOf, type LinkValue } from "./link-picker";
import { CAPTION_MAX } from "./new-reel-form";
import { useDeleteReel, usePublishReel, useStudioReel, useUpdateReel } from "./queries";
import { canEdit, canPublish, statusOf } from "./status";
import { ReelStatusChip } from "./status-chip";
import type { StudioReel } from "./types";

function EditForm({ reel }: { reel: StudioReel }) {
  const update = useUpdateReel(reel.id);
  const [caption, setCaption] = useState(reel.caption);
  const [commentsOn, setCommentsOn] = useState(reel.commentsEnabled);
  const [link, setLink] = useState<LinkValue>(linkValueOf(reel));
  const [saved, setSaved] = useState(false);
  const dirty = caption.trim() !== reel.caption || commentsOn !== reel.commentsEnabled || link !== linkValueOf(reel);

  return (
    <form
      className="flex max-w-xl flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!dirty || update.isPending) return;
        setSaved(false);
        // Both ids are always sent, so switching from a gig to a course clears the gig in the same request.
        update.mutate({ caption: caption.trim(), commentsEnabled: commentsOn, ...linkIds(link) }, { onSuccess: () => setSaved(true) });
      }}
    >
      <div className="flex flex-col gap-1">
        <Label htmlFor="edit-caption">Caption</Label>
        <Textarea id="edit-caption" value={caption} maxLength={CAPTION_MAX} rows={4} onChange={(e) => (setSaved(false), setCaption(e.target.value))} />
        <p className="text-sm text-muted-foreground">
          {caption.length}/{CAPTION_MAX}. Hashtags follow the caption.
        </p>
      </div>
      <LinkPicker value={link} onChange={(v) => (setSaved(false), setLink(v))} current={reel} />
      <div className="flex items-center justify-between gap-3 rounded-md border border-border p-3">
        <Label htmlFor="edit-comments">Allow comments</Label>
        <Switch id="edit-comments" checked={commentsOn} onCheckedChange={(v) => (setSaved(false), setCommentsOn(v))} />
      </div>
      {update.isError && (
        <p role="alert" className="text-sm text-error">
          {friendlyMessage(update.error)}
        </p>
      )}
      <div className="flex items-center gap-3">
        <Button type="submit" className="h-11 md:h-9" disabled={!dirty || update.isPending}>
          {update.isPending ? "Saving" : "Save changes"}
        </Button>
        {saved && !dirty && (
          <p role="status" className="text-sm text-muted-foreground">
            Saved
          </p>
        )}
      </div>
    </form>
  );
}

function PublishPanel({ reel }: { reel: StudioReel }) {
  const publish = usePublishReel(reel.id);
  return (
    <div className="flex flex-col items-start gap-2">
      <Button type="button" disabled={publish.isPending} onClick={() => publish.mutate()}>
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

function DeletePanel({ reel }: { reel: StudioReel }) {
  const router = useRouter();
  const remove = useDeleteReel(reel.id);
  const [asking, setAsking] = useState(false);
  return (
    <section aria-labelledby="delete-reel" className="flex flex-col gap-2 border-t border-border pt-6">
      <h2 id="delete-reel" className="font-display text-lg font-bold">
        Delete this reel
      </h2>
      <p className="text-sm text-muted-foreground">It disappears for everyone. Today&apos;s posting slot is not given back.</p>
      {asking ? (
        <div role="group" aria-label="Delete this reel" className="flex flex-wrap items-center gap-2 rounded-md border border-error/40 p-3 text-sm">
          <span>Delete this reel for good?</span>
          <Button type="button" variant="destructive" size="sm" disabled={remove.isPending} onClick={() => remove.mutate(undefined, { onSuccess: () => router.push("/studio/reels") })}>
            {remove.isPending ? "Deleting" : "Yes, delete"}
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => setAsking(false)}>
            Keep
          </Button>
        </div>
      ) : (
        <Button type="button" variant="outline" className="w-fit" onClick={() => setAsking(true)}>
          Delete reel
        </Button>
      )}
      {remove.isError && (
        <p role="alert" className="text-sm text-error">
          {friendlyMessage(remove.error)}
        </p>
      )}
    </section>
  );
}

/** One reel in the Studio: its state, edit caption / link / comments, publish when held, analytics, delete. */
export function ReelEditor({ id }: { id: string }) {
  const query = useStudioReel(id);
  if (query.isPending) return <Loading label="Loading the reel" />;
  if (query.isError) {
    if (query.error instanceof ApiError && query.error.status === 404) {
      return <NoAccess title="Reel not found" hint="It may have been deleted." action={<Button asChild variant="outline"><Link href="/studio/reels">Back to your reels</Link></Button>} />;
    }
    return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  }
  const reel = query.data;
  const status = statusOf(reel);
  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/studio/reels" className="rounded-sm text-sm text-muted-foreground underline-offset-4 hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/60">
          All reels
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="font-display text-2xl font-bold">Edit reel</h1>
          <ReelStatusChip reel={reel} />
        </div>
        {status.detail && (
          <p role="status" className="mt-2 text-sm text-muted-foreground">
            {status.detail}
          </p>
        )}
        {reel.status === "PUBLISHED" && (
          <p className="mt-2 text-sm">
            <Link href={`/reels/${reel.id}`} className="rounded-sm text-link underline-offset-4 hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/60">
              Watch it in the feed
            </Link>
          </p>
        )}
      </div>

      {canPublish(reel) && <PublishPanel reel={reel} />}
      {canEdit(reel) ? <EditForm key={reel.id} reel={reel} /> : null}

      {reel.status === "PUBLISHED" && (
        <section aria-labelledby="reel-analytics" className="flex flex-col gap-2">
          <h2 id="reel-analytics" className="font-display text-lg font-bold">
            Analytics
          </h2>
          <ReelAnalyticsPanel id={reel.id} />
        </section>
      )}
      <DeletePanel reel={reel} />
    </div>
  );
}
