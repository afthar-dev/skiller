"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import { useEffect, useRef } from "react";
import { UploadField } from "@/components/upload-field";
import { Button } from "@/components/ui/button";
import { SaveBadge } from "@/features/studio-courses";
import { useAssetImage } from "@/features/profile";
import { useGigFields } from "./use-gig-fields";
import type { StudioGig } from "./types";

const IMAGE_TYPES = "image/jpeg,image/png,image/webp";
const MAX_PICTURES = 10;

function Picture({ assetId, label, size }: { assetId: string; label: string; size: "256" | "1024" }) {
  const url = useAssetImage(assetId, size);
  if (!url) return <div aria-label={`${label} (preview loading)`} role="img" className="aspect-[4/3] w-full rounded-md bg-muted" />;
  // A plain img: the API serves a sized webp from the media host, so next/image's optimiser adds nothing.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={label} width={size === "1024" ? 1024 : 256} height={size === "1024" ? 768 : 192} className="aspect-[4/3] w-full rounded-md bg-muted object-cover" />;
}

/**
 * The cover and the gallery. A picture is attached only when the upload engine reports it READY (UploadField calls onReady then, and not
 * before), so an unfinished or failed upload never reaches the gig. The gallery is saved as a whole each time it changes.
 */
export function GalleryTab({ gig, locked }: { gig: StudioGig; locked: boolean }) {
  const fields = useGigFields(gig.id);
  const gallery = gig.galleryAssetIds;
  // The newest list the seller has asked for. The gig prop only changes when a save comes back, so building the next list from it would drop
  // an edit made while another save was running. It follows the prop whenever no save of ours is in flight.
  const latest = useRef(gallery);
  const saving = useRef(0);
  const shown = useRef(gallery);
  useEffect(() => {
    shown.current = gallery;
    if (saving.current === 0) latest.current = gallery;
  }, [gallery]);

  function saveList(next: string[]) {
    latest.current = next;
    saving.current++;
    void fields.save("gallery", { galleryAssetIds: next }).finally(() => {
      saving.current--;
      if (saving.current === 0) latest.current = shown.current; // all saves are back: the gig prop is the truth again
    });
  }

  function move(assetId: string, by: -1 | 1) {
    const next = [...latest.current];
    const index = next.indexOf(assetId);
    if (index < 0 || index + by < 0 || index + by >= next.length) return;
    next.splice(index, 1);
    next.splice(index + by, 0, assetId);
    saveList(next);
  }

  return (
    <div className="flex max-w-2xl flex-col gap-8">
      <section aria-labelledby={`cover-${gig.id}`} className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 id={`cover-${gig.id}`} className="font-display text-lg font-bold">
            Cover picture
          </h2>
          <SaveBadge state={fields.state("cover")} />
        </div>
        {gig.coverAssetId ? <div className="max-w-sm"><Picture assetId={gig.coverAssetId} label="Current cover" size="1024" /></div> : <p className="text-sm text-muted-foreground">No cover yet. A gig needs one to go live.</p>}
        {!locked && (
          <UploadField
            purpose="thumbnail"
            slot={`gig-${gig.id}-cover`}
            accept={IMAGE_TYPES}
            maxBytes={10 * 1024 * 1024}
            label={gig.coverAssetId ? "Replace cover" : "Upload cover"}
            hint="JPEG, PNG or WebP, up to 10 MB. It is the picture on the gig card."
            onReady={(assetId) => fields.save("cover", { coverAssetId: assetId })}
          />
        )}
      </section>

      <section aria-labelledby={`gallery-${gig.id}`} className="flex flex-col gap-3 border-t border-border pt-6">
        <div className="flex items-center justify-between gap-2">
          <h2 id={`gallery-${gig.id}`} className="font-display text-lg font-bold">
            Gallery
          </h2>
          <SaveBadge state={fields.state("gallery")} />
        </div>
        {gallery.length === 0 ? (
          <p className="text-sm text-muted-foreground">No gallery pictures yet. Up to {MAX_PICTURES}.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {gallery.map((assetId, i) => (
              <li key={assetId} className="flex flex-col gap-2 rounded-lg border border-border p-2">
                <Picture assetId={assetId} label={`Gallery picture ${i + 1}`} size="256" />
                {!locked && (
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" size="sm" aria-label={`Move picture ${i + 1} earlier`} disabled={i === 0} onClick={() => move(assetId, -1)}>
                      <ArrowUp aria-hidden />
                    </Button>
                    <Button type="button" variant="outline" size="sm" aria-label={`Move picture ${i + 1} later`} disabled={i === gallery.length - 1} onClick={() => move(assetId, 1)}>
                      <ArrowDown aria-hidden />
                    </Button>
                    <Button type="button" variant="outline" size="sm" aria-label={`Remove picture ${i + 1}`} onClick={() => saveList(latest.current.filter((id) => id !== assetId))}>
                      Remove
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {!locked &&
          (gallery.length >= MAX_PICTURES ? (
            <p className="text-sm text-muted-foreground">The gallery is full. Remove a picture to add another.</p>
          ) : (
            <UploadField
              purpose="gig_gallery"
              slot={`gig-${gig.id}-gallery`}
              accept={IMAGE_TYPES}
              maxBytes={10 * 1024 * 1024}
              label="Add a gallery picture"
              hint="JPEG, PNG or WebP, up to 10 MB each."
              onReady={(assetId) => (latest.current.includes(assetId) ? undefined : saveList([...latest.current, assetId]))}
            />
          ))}
      </section>
    </div>
  );
}
