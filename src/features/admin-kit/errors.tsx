"use client";

import { useEffect } from "react";
import { ErrorState, NoAccess } from "@/components/page-states";
import { useSession } from "@/features/auth";
import { ApiError, friendlyMessage, hasFriendlyMessage } from "@/lib/api";

/** True for the API's final "no" (a 403 that is not a step-up demand, which the client answers by itself). */
export const isForbidden = (error: unknown): boolean => error instanceof ApiError && error.status === 403 && error.code !== "STEP_UP_REQUIRED";

/**
 * What staff read after a failed admin call. Staff get the API's own sentence for a rule it refused (a role still in use, a category
 * with courses), since that sentence is the useful part; a server fault or a lost connection gets the generic copy.
 */
export function adminMessage(error: unknown): string {
  // A 403 for a rule (maker-checker: "not the person who approved it") is not a missing permission: it keeps its own sentence.
  if (error instanceof ApiError && error.status === 403 && error.code !== "FORBIDDEN" && hasFriendlyMessage(error.code)) return friendlyMessage(error);
  if (isForbidden(error)) return "You don't have access to do that.";
  if (error instanceof ApiError && error.status >= 400 && error.status < 500 && error.code !== "VALIDATION_FAILED" && error.message) {
    const generic = friendlyMessage(error);
    // A code the app has copy for keeps its copy; an unknown one shows the API's sentence.
    return generic.startsWith("Something went wrong") ? error.message : generic;
  }
  return friendlyMessage(error);
}

/**
 * A failed admin view. A 403 is the no-access state (no data, no crash) and re-reads `GET /v1/me` once, so a permission removed
 * mid-session also disappears from the menu. Anything else is the usual error state with a retry.
 */
export function AdminError({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { reload } = useSession();
  const forbidden = isForbidden(error);
  useEffect(() => {
    if (forbidden) void reload();
    // One refresh per error, not per render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error]);
  if (forbidden) return <NoAccess />;
  return <ErrorState error={error} onRetry={onRetry} />;
}
