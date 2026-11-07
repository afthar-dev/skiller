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
};

export function friendlyMessage(error: unknown): string {
  if (error instanceof ApiError) {
    const wait = (error.details as { retryAfterSec?: unknown } | null)?.retryAfterSec;
    if (error.code === "RATE_LIMITED" && typeof wait === "number" && wait > 0) {
      return `Too many attempts. Please try again in ${waitText(Math.ceil(wait))}.`;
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
