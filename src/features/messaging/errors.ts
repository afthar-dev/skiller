import { ApiError, friendlyMessage } from "@/lib/api";

/** One neutral text for every reason the API refuses a message: a block, the person's own setting, their account. Never a guess. */
export const NOT_ALLOWED_TEXT = "You can't message this person.";

export const isNotAllowed = (error: unknown): boolean => error instanceof ApiError && error.code === "MESSAGING_NOT_ALLOWED";

/** What the member reads when sending or starting a conversation fails. A 429 shows the API's own words (daily and hourly limits differ). */
export function messagingError(error: unknown): string {
  if (isNotAllowed(error)) return NOT_ALLOWED_TEXT;
  if (error instanceof ApiError && error.status === 429 && error.message && !error.message.startsWith("Request failed")) return error.message;
  return friendlyMessage(error);
}
