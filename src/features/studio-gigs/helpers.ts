import { ApiError, fieldErrors, friendlyMessage } from "@/lib/api";
import { formatPaise } from "@/lib/money/format";
import { studioErrorText } from "@/features/studio-courses";
import type { GigStatus, StudioGig } from "./types";

export type StatusView = { key: "draft" | "active" | "paused" | "hidden" | "removed"; label: string };

/** The seller's words for a gig state. */
export function statusOf(status: GigStatus): StatusView {
  switch (status) {
    case "ACTIVE":
      return { key: "active", label: "Active" };
    case "PAUSED":
      return { key: "paused", label: "Paused" };
    case "HIDDEN":
      return { key: "hidden", label: "Hidden" };
    case "REMOVED":
      return { key: "removed", label: "Removed" };
    default:
      return { key: "draft", label: "Draft" };
  }
}

/** Hidden and removed gigs are in moderation's hands: the seller can read them and delete them, nothing else. */
export const isModerated = (gig: Pick<StudioGig, "status">): boolean => gig.status === "HIDDEN" || gig.status === "REMOVED";

/**
 * What a moderated state means. The API gives the state, not a written reason, so this says what the state is and what can happen next.
 */
export function moderationNote(status: GigStatus): string | null {
  if (status === "HIDDEN") return "This gig is hidden while a moderator looks at reports about it. It is off every public page and you cannot edit it. If the reports are dismissed it goes live again.";
  if (status === "REMOVED") return "A moderator removed this gig after reports were upheld. It is off every public page and cannot be edited or put live again. You can still delete it.";
  return null;
}

export type PublishReason = { code: string; message: string };

/** The checklist from `422 GIG_NOT_PUBLISHABLE`, or null when the error is something else. */
export function publishReasons(error: unknown): PublishReason[] | null {
  if (!(error instanceof ApiError) || error.code !== "GIG_NOT_PUBLISHABLE") return null;
  const reasons = (error.details as { reasons?: unknown } | null)?.reasons;
  if (!Array.isArray(reasons)) return [];
  return reasons.flatMap((r): PublishReason[] => {
    const reason = r as Partial<PublishReason> | null;
    return reason && typeof reason.message === "string" ? [{ code: String(reason.code ?? ""), message: reason.message }] : [];
  });
}

const isPaise = (v: unknown): v is string => typeof v === "string" && /^\d+$/.test(v);

/** The price rule from `422 GIG_PRICE_INVALID`: the limits in paise as the API sent them, and which package (index in the list sent) it was. */
export function priceLimits(error: unknown): { minPaise: string; maxPaise: string; index: number | null } | null {
  if (!(error instanceof ApiError) || error.code !== "GIG_PRICE_INVALID") return null;
  const d = error.details as { minPaise?: unknown; maxPaise?: unknown; field?: unknown } | null;
  if (!isPaise(d?.minPaise) || !isPaise(d?.maxPaise)) return null;
  const at = typeof d?.field === "string" ? /^packages\[(\d+)\]/.exec(d.field) : null;
  return { minPaise: d.minPaise, maxPaise: d.maxPaise, index: at ? Number(at[1]) : null };
}

/** Whether the error means the gig is no longer in a state this action fits (a moderator acted, or another tab did): reload it. */
export const isStateError = (error: unknown): boolean => error instanceof ApiError && error.code === "GIG_STATE_INVALID";

/** A sentence for an error from a gig call. The API words its own rule refusals for people; limits come from the details it sends. */
export function gigErrorText(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case "GIG_PRICE_INVALID": {
        const limits = priceLimits(error);
        return limits ? `A package price must be between ${formatPaise(limits.minPaise)} and ${formatPaise(limits.maxPaise)}.` : error.message;
      }
      case "GIG_STATE_INVALID":
      case "GIG_NOT_PUBLISHABLE":
      case "MEDIA_NOT_USABLE":
      case "GIG_NOT_FOUND":
        return error.message;
      case "ENTITLEMENT_LIMIT_REACHED": {
        const limit = (error.details as { limit?: unknown } | null)?.limit;
        return typeof limit === "number" ? `Your plan allows ${limit} active ${limit === 1 ? "gig" : "gigs"}, and they are all in use. Pause one or upgrade your plan.` : "Your plan's limit of active gigs has been reached. Pause one or upgrade your plan.";
      }
      case "VALIDATION_FAILED": {
        const first = Object.values(fieldErrors(error))[0];
        return first ?? friendlyMessage(error);
      }
    }
  }
  return studioErrorText(error);
}
