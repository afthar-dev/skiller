export type ApiErrorInit = {
  status: number;
  code: string;
  message: string;
  details?: unknown;
  requestId?: string;
};

export class ApiError extends Error {
  status: number;
  code: string;
  details: unknown;
  requestId?: string;

  constructor(init: ApiErrorInit) {
    super(init.message);
    this.name = "ApiError";
    this.status = init.status;
    this.code = init.code;
    this.details = init.details ?? null;
    this.requestId = init.requestId;
  }
}

type ErrorBody = { error?: { code?: unknown; message?: unknown; details?: unknown }; requestId?: unknown };

/** Builds an ApiError from a parsed error body `{ error: { code, message, details }, requestId }`. */
export function apiErrorFrom(status: number, body: unknown): ApiError {
  const b = (typeof body === "object" && body !== null ? body : {}) as ErrorBody;
  const e = b.error ?? {};
  return new ApiError({
    status,
    code: typeof e.code === "string" ? e.code : "UNKNOWN",
    message: typeof e.message === "string" ? e.message : `Request failed with status ${status}`,
    details: e.details ?? null,
    requestId: typeof b.requestId === "string" ? b.requestId : undefined,
  });
}

export async function readApiError(response: Response): Promise<ApiError> {
  let body: unknown = null;
  try {
    body = await response.clone().json();
  } catch {
    // Non-JSON error body; fall through with an empty one.
  }
  return apiErrorFrom(response.status, body);
}

/**
 * The data of a successful call; throws ApiError for any failed one. The status decides, not the body: a gateway's 502 or 503 with an
 * empty body comes back with no `error`, and must not look like a call that worked.
 */
export function unwrap<T>(result: { data?: T; error?: unknown; response: Response }): T {
  if ((result.response?.status ?? 0) >= 400 || (result.error !== undefined && result.error !== null)) {
    throw apiErrorFrom(result.response?.status ?? 0, result.error);
  }
  return result.data as T;
}

/** A sign-in or step-up code that can never work any more (expired, or too many wrong tries): only a new code helps. */
export function isDeadCode(error: unknown): boolean {
  return error instanceof ApiError && (error.code === "OTP_EXPIRED" || error.code === "OTP_LOCKED");
}

function waitText(seconds: number): string {
  if (seconds < 60) return `${seconds} second${seconds === 1 ? "" : "s"}`;
  const minutes = Math.ceil(seconds / 60);
  return `${minutes} minute${minutes === 1 ? "" : "s"}`;
}

const MESSAGES: Record<string, string> = {
  VALIDATION_FAILED: "Please check the highlighted fields and try again.",
  RATE_LIMITED: "Too many attempts. Please wait a moment and try again.",
  NOT_FOUND: "We could not find what you were looking for.",
  FORBIDDEN: "You do not have permission to do that.",
  AUTH_REQUIRED: "Please sign in to continue.",
  AUTH_SESSION_EXPIRED: "Your session has expired. Please sign in again.",
  AUTH_TOKEN_INVALID: "That link is invalid or has expired.",
  AUTH_ACCOUNT_SUSPENDED: "This account is suspended.",
  OTP_INVALID: "That code is not correct. Please try again.",
  OTP_EXPIRED: "That code has expired. Request a new code to continue.",
  OTP_LOCKED: "Too many wrong codes. Request a new code to continue.",
  STEP_UP_REQUIRED: "Please verify your email code to continue.",
  SERVICE_UNAVAILABLE: "The service is temporarily unavailable. Please try again shortly.",
  COUPON_NOT_FOUND: "We could not find that coupon code.",
  COUPON_INACTIVE: "This coupon is no longer active.",
  COUPON_EXPIRED: "This coupon has expired.",
  COUPON_NOT_APPLICABLE: "This coupon does not apply to this course.",
  COUPON_EXHAUSTED: "This coupon has been used up.",
  COUPON_ALREADY_USED: "You have already used this coupon.",
  CHECKOUT_TOTAL_TOO_LOW: "This coupon leaves less than 1 rupee to pay. Try another code.",
  CHECKOUT_SELF_PURCHASE: "You cannot buy your own course.",
  PAYMENT_GATEWAY_ERROR: "The payment service is unavailable right now. Please try again shortly.",
  PAYMENT_SIGNATURE_INVALID: "We could not confirm that payment. If money left your account, it will show in your orders.",
  IDEMPOTENCY_IN_PROGRESS: "Your payment is still being set up. Wait a moment and try again.",
  COURSE_PAYMENT_REQUIRED: "This course has to be bought.",
  COURSE_OWN: "You author this course.",
  COURSE_NOT_ENROLLED: "Enrol in this course to open its lessons.",
  QUIZ_EMPTY: "This quiz has no questions yet.",
  QUIZ_ANSWER_INVALID: "One of your answers is not valid. Reload the quiz and try again.",
  QA_NOT_ALLOWED: "Enrol in this course to take part in the discussion.",
  REVIEW_NOT_ALLOWED: "Only enrolled learners can review a course, and not their own.",
  CERTIFICATE_NAME_SET: "The name on this certificate is already set.",
  CERTIFICATE_NAME_INVALID: "Enter a name made of visible characters.",
  CERTIFICATE_NAME_REQUIRED: "Set the name for this certificate first.",
  CERTIFICATE_REVOKED: "This certificate has been revoked.",
  REEL_NOT_FOUND: "This reel is no longer available.",
  COMMENT_NOT_FOUND: "That comment is no longer there.",
  COMMENTS_DISABLED: "The creator turned comments off for this reel.",
  ENTITLEMENT_LIMIT_REACHED: "You have reached your plan's daily reel limit. You can publish this reel after midnight (IST), or upgrade your plan.",
  MEDIA_NOT_USABLE: "That video cannot be used for a reel. Upload it again.",
  COURSE_NOT_LINKABLE: "You can link only a published course of your own.",
  GIG_NOT_LINKABLE: "You can link only a live gig of your own.",
  REEL_LINK_CONFLICT: "A reel can link a course or a gig, not both.",
  REEL_STATE_INVALID: "This reel can no longer be changed.",
  HASHTAG_INVALID: "That is not a valid hashtag.",
  PAYOUT_SELF_APPROVAL: "A payout cannot be approved by the person who requested it.",
  PAYOUT_SELF_RESOLUTION: "Someone other than the person who approved this payout must resolve it.",
  PAYOUT_SELF_SETTLEMENT: "Someone other than the person who approved this payout must confirm it.",
  PAYOUT_NOT_PENDING: "This payout has already been decided. Reload to see where it is.",
  PAYOUT_NOT_AWAITING_TRANSFER: "This payout is no longer waiting for a bank transfer. Reload to see where it is.",
  PAYOUT_ACCOUNT_SETUP_REQUIRED: "The seller's payout account was added under the other payout method. They need to add it again before this payout can be paid.",
  PAYOUT_TRANSFER_DETAILS_UNAVAILABLE: "The full account details are not on file for this payout. The seller needs to add their payout account again.",
  PAYOUT_METHOD_NOT_CONFIGURED: "RazorpayX is not set up on the server yet. Add the RazorpayX account number and webhook secret, then switch.",
};

/** True when the app has its own sentence for this error code (used where a code-specific sentence should win over a generic one). */
export const hasFriendlyMessage = (code: string): boolean => code in MESSAGES;

const NOT_PURCHASABLE: Record<string, string> = {
  COURSE_ALREADY_ENROLLED: "You already have this course.",
  COURSE_OWN: "You author this course.",
  COURSE_FREE: "This course is free. Enrol instead of paying.",
  COURSE_ORG_SEAT: "This course is included with your organization seat.",
  COURSE_NOT_AVAILABLE: "This course is not available to buy right now.",
};

export function friendlyMessage(error: unknown): string {
  if (error instanceof ApiError) {
    const wait = (error.details as { retryAfterSec?: unknown } | null)?.retryAfterSec;
    if (error.code === "RATE_LIMITED" && typeof wait === "number" && wait > 0) {
      return `Too many attempts. Please try again in ${waitText(Math.ceil(wait))}.`;
    }
    if (error.code === "QUIZ_COOLDOWN") {
      return typeof wait === "number" && wait > 0 ? `Wait ${waitText(Math.ceil(wait))} before trying this quiz again.` : "Wait a minute before trying this quiz again.";
    }
    if (error.code === "ITEM_NOT_PURCHASABLE") {
      const reason = (error.details as { reason?: unknown } | null)?.reason;
      return (typeof reason === "string" && NOT_PURCHASABLE[reason]) || "This item cannot be bought right now.";
    }
    const known = MESSAGES[error.code];
    if (known) return known;
    return error.requestId
      ? `Something went wrong. Please try again. Reference: ${error.requestId}`
      : "Something went wrong. Please try again.";
  }
  return "We could not reach the server. Check your connection and try again.";
}

export function fieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError) || error.code !== "VALIDATION_FAILED") return {};
  const fields = (error.details as { fields?: unknown } | null)?.fields;
  if (typeof fields !== "object" || fields === null) return {};
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(fields)) {
    const first = Array.isArray(value) ? value[0] : value;
    if (typeof first === "string") out[name] = first;
  }
  return out;
}
