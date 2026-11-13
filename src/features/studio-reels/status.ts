import type { StudioReel } from "./types";

export type StatusView = { key: "processing" | "published" | "held" | "failed" | "hidden" | "removed" | "deleted"; label: string; detail: string | null };

/** Why a video failed, in words a creator can act on. Codes not listed here get the generic sentence, never the raw code. */
const FAILURE_TEXT: Record<string, string> = {
  DURATION_EXCEEDED: "it is longer than a reel can be.",
  NO_VIDEO_STREAM: "the file has no video in it.",
  INVALID_MEDIA: "the file is not a video we can read.",
  MEDIA_TYPE_MISMATCH: "the file is not the kind of video it was uploaded as.",
  UPLOAD_SIZE_MISMATCH: "the upload did not arrive in full. Upload it again as a new reel.",
  SOURCE_CHANGED: "the file changed while it was being prepared. Upload it again as a new reel.",
  PROCESSING_TIMEOUT: "it took too long to prepare. Try a shorter or smaller video as a new reel.",
  PROCESSING_ERROR: "something went wrong while preparing it. Upload it again as a new reel.",
  MEDIA_FAILED: "something went wrong while preparing it. Upload it again as a new reel.",
};
const FAILED_FALLBACK = "The video could not be processed. Upload it again as a new reel.";
const failureDetail = (code: string | null | undefined): string => {
  const text = code ? FAILURE_TEXT[code] : undefined;
  return text ? `The video could not be processed: ${text}` : FAILED_FALLBACK;
};

/** The state of a reel as a short label, and what it means for the creator. */
export function statusOf(reel: Pick<StudioReel, "status" | "failureReason">): StatusView {
  switch (reel.status) {
    case "PROCESSING":
      return { key: "processing", label: "Processing", detail: "Your video is being prepared. The reel goes live by itself when it is ready." };
    case "PUBLISHED":
      return { key: "published", label: "Published", detail: null };
    case "LIMIT_REACHED":
      return reel.failureReason === "POSTING_RESTRICTED"
        ? { key: "held", label: "On hold", detail: "Posting is paused on your account. You can publish this reel when the pause ends." }
        : { key: "held", label: "Held by daily limit", detail: "You reached your plan's daily reel limit. This reel is saved and can go live after midnight (IST), or when your plan allows more." };
    case "FAILED":
      return { key: "failed", label: "Failed", detail: failureDetail(reel.failureReason) };
    case "HIDDEN":
      return { key: "hidden", label: "Hidden", detail: "This reel is hidden while moderators look at reports about it." };
    case "REMOVED":
      return { key: "removed", label: "Removed", detail: "Moderators removed this reel." };
    default:
      return { key: "deleted", label: "Deleted", detail: null };
  }
}

/** Reels still on their way to being live: the list keeps asking about them. */
export const isSettling = (reel: Pick<StudioReel, "status">): boolean => reel.status === "PROCESSING";
/** The creator can ask to publish these. */
export const canPublish = (reel: Pick<StudioReel, "status">): boolean => reel.status === "LIMIT_REACHED";
/** Caption, link and comments can still be changed. */
export const canEdit = (reel: Pick<StudioReel, "status">): boolean => reel.status === "PROCESSING" || reel.status === "PUBLISHED" || reel.status === "LIMIT_REACHED";
