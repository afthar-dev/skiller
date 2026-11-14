import * as Sentry from "@sentry/nextjs";

/** The API's request id when the error came from a failed call (ApiError), so a Sentry event can be matched to the backend log line. */
export function requestIdOf(error: unknown): string | undefined {
  const id = (error as { requestId?: unknown } | null)?.requestId;
  return typeof id === "string" && id ? id : undefined;
}

/** Sends an error to Sentry tagged with `requestId` (and Next's `digest`). Does nothing when Sentry is off. */
export function reportError(error: Error & { digest?: string }) {
  Sentry.withScope((scope) => {
    const requestId = requestIdOf(error);
    if (requestId) scope.setTag("requestId", requestId);
    if (error.digest) scope.setTag("digest", error.digest);
    Sentry.captureException(error);
  });
}
