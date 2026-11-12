"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { UploadField } from "@/components/upload-field";
import { friendlyMessage } from "@/lib/api";
import { useUpload } from "@/lib/upload";
import { LinkPicker, linkIds, type LinkValue } from "./link-picker";
import { useCreateReel } from "./queries";

export const CAPTION_MAX = 2200;
const SLOT = "studio-new-reel";
const MB = 1024 * 1024;

/**
 * Post a reel: upload the video, write a caption, optionally link a course or gig, choose whether comments are on. The reel can be
 * posted while the video is still processing; it goes live by itself when ready, or waits (with a Publish button) if the day's limit is full.
 */
export function NewReelForm() {
  const router = useRouter();
  // Sees the same upload as the field below (same slot) so the form knows the asset as soon as the file is stored.
  const upload = useUpload({ purpose: "reel", slot: SLOT });
  const [asset, setAsset] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [commentsOn, setCommentsOn] = useState(true);
  const [link, setLink] = useState<LinkValue>("");
  const create = useCreateReel();

  // Keep the asset once it is known: the engine empties the slot when the video turns ready, and posting must still work after that.
  const live = upload.assetId && (upload.state === "processing" || upload.state === "ready") ? upload.assetId : null;
  const [seen, setSeen] = useState<string | null>(null);
  if (live !== seen) {
    setSeen(live);
    if (live) setAsset(live);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!asset || create.isPending) return;
    const ids = linkIds(link);
    create.mutate(
      {
        mediaAssetId: asset,
        caption: caption.trim(),
        commentsEnabled: commentsOn,
        ...(ids.linkedCourseId ? { linkedCourseId: ids.linkedCourseId } : {}),
        ...(ids.linkedGigId ? { linkedGigId: ids.linkedGigId } : {}),
      },
      {
        onSuccess: (reel) => {
          upload.reset();
          router.push(`/studio/reels/${reel.id}`);
        },
      },
    );
  }

  return (
    <form onSubmit={submit} className="flex max-w-xl flex-col gap-5">
      <div className="flex flex-col gap-2">
        {asset ? (
          <div className="flex items-center justify-between gap-3 rounded-md border border-border p-3">
            <p role="status" className="text-sm">
              {upload.state === "processing" ? "Video uploaded. It is being prepared, you can post now." : "Video ready."}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                upload.reset();
                setAsset(null);
              }}
            >
              Choose another
            </Button>
          </div>
        ) : (
          <UploadField
            purpose="reel"
            slot={SLOT}
            accept="video/mp4,video/quicktime,video/webm"
            maxBytes={200 * MB}
            label="Video"
            hint="MP4, MOV or WebM, up to 200 MB and 90 seconds. Vertical (9:16) looks best. Keep this tab open while it uploads."
            onReady={() => undefined}
          />
        )}
      </div>

      <div className="flex flex-col gap-1">
        <Label htmlFor="reel-caption">Caption</Label>
        <Textarea id="reel-caption" value={caption} maxLength={CAPTION_MAX} rows={4} onChange={(e) => setCaption(e.target.value)} aria-describedby="reel-caption-hint" />
        <p id="reel-caption-hint" className="text-sm text-muted-foreground">
          Plain text. Words that start with # become hashtags people can follow. {caption.length}/{CAPTION_MAX}
        </p>
      </div>

      <LinkPicker value={link} onChange={setLink} />

      <div className="flex items-center justify-between gap-3 rounded-md border border-border p-3">
        <Label htmlFor="reel-comments" className="flex flex-col items-start gap-0.5">
          Allow comments
          <span className="text-sm font-normal text-muted-foreground">You can change this later.</span>
        </Label>
        <Switch id="reel-comments" checked={commentsOn} onCheckedChange={setCommentsOn} />
      </div>

      {create.isError && (
        <p role="alert" className="text-sm text-error">
          {friendlyMessage(create.error)}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" className="h-11 md:h-9" disabled={!asset || create.isPending}>
          {create.isPending ? "Posting" : "Post reel"}
        </Button>
        <Button type="button" variant="outline" className="h-11 md:h-9" onClick={() => router.push("/studio/reels")}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
